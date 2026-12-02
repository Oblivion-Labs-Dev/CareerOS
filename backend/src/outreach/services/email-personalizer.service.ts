import { Injectable, Logger, Optional } from '@nestjs/common';
import { execFileSync, spawn } from 'child_process';
import { SettingsService } from '../../settings/settings.service';
import { Prospect } from '../models/outreach.models';
import { CandidateOutreachContext } from './candidate-context.service';

export interface PersonalizedEmailOutput {
  prospectId: string;
  subject: string;
  body: string;
  llmProvider: string;
}

function buildSystemInstructions(candidate: CandidateOutreachContext): string {
  const targets = candidate.targetRoles.length > 0 ? candidate.targetRoles.join(' / ') : 'Software Engineering';
  return `You write concise, authentic cold outreach emails from ${candidate.fullName} to hiring managers, founders, and recruiters.

STRICT RULES:
- Return ONLY a valid JSON array matching the schema: [{"prospectId":"...","subject":"...","body":"..."}].
- No markdown fences, no commentary, no extra keys.
- Every email MUST be 110–150 words, plain text (no markdown bolding/bullets), warm and direct engineer-to-engineer tone.
- NEVER use clichés ("I hope this email finds you well", "I am writing to express my interest", "synergy", "passionate self-starter").
- Reference the specific company, role they are hiring for, and relevant tech/problem from their posting.
- ${candidate.fullName} is targeting ${targets} roles. Pitch them authentically for those roles.
- Ground every claim strictly in ${candidate.fullName}'s real profile below (never invent metrics, employers, degrees, or skills).
- Highlight 1–2 concrete achievements or projects from their profile that best match the company's stack.
- Include only the links that exist in their profile at the bottom.`;
}

@Injectable()
export class EmailPersonalizerService {
  private readonly logger = new Logger(EmailPersonalizerService.name);
  private claudeCliChecked = false;
  private claudeCliAvailable = false;

  constructor(@Optional() private readonly settingsService?: SettingsService) {}

  isClaudeCliAvailable(): boolean {
    if (!this.claudeCliChecked) {
      this.claudeCliChecked = true;
      try {
        execFileSync('which', ['claude'], { stdio: 'ignore' });
        this.claudeCliAvailable = true;
      } catch {
        this.claudeCliAvailable = false;
      }
    }
    return this.claudeCliAvailable;
  }

  async personalizeBatch(
    prospects: Prospect[],
    candidate: CandidateOutreachContext,
  ): Promise<PersonalizedEmailOutput[]> {
    if (prospects.length === 0) return [];

    const results = new Map<string, PersonalizedEmailOutput>();
    const chunkSize = 5;

    for (let i = 0; i < prospects.length; i += chunkSize) {
      const chunk = prospects.slice(i, i + chunkSize);
      const generated = await this.generateChunk(chunk, candidate);
      for (const item of generated) {
        results.set(item.prospectId, item);
      }
    }

    return prospects.map(
      (p) => results.get(p.prospectId) ?? this.buildDeterministicEmail(p, candidate),
    );
  }

  private async generateChunk(
    chunk: Prospect[],
    candidate: CandidateOutreachContext,
  ): Promise<PersonalizedEmailOutput[]> {
    const prompt = this.buildBatchPrompt(chunk, candidate);
    const llm = this.settingsService?.getResolvedSettings().llm;
    const anthropicKey = llm?.anthropicApiKey || process.env.ANTHROPIC_API_KEY?.trim() || '';
    const geminiKey = llm?.geminiApiKey || process.env.GEMINI_API_KEY?.trim() || '';
    const openaiKey = llm?.openaiApiKey || process.env.OPENAI_API_KEY?.trim() || '';

    // Tier 1: Anthropic REST API
    if (anthropicKey) {
      try {
        const parsed = await this.callAnthropicApi(prompt, anthropicKey);
        const mapped = this.mapParsedItems(chunk, parsed, 'anthropic-api');
        if (mapped.length === chunk.length) return mapped;
      } catch (err) {
        this.logger.warn(`Anthropic API personalization failed: ${(err as Error).message}`);
      }
    }

    // Tier 2: Gemini or OpenAI
    if (geminiKey) {
      try {
        const parsed = await this.callOpenAiCompat(
          'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
          llm?.geminiModel || 'gemini-2.5-flash',
          geminiKey,
          prompt,
        );
        const mapped = this.mapParsedItems(chunk, parsed, 'gemini');
        if (mapped.length > 0) {
          const byId = new Map(mapped.map((m) => [m.prospectId, m]));
          return chunk.map((p) => byId.get(p.prospectId) ?? this.buildDeterministicEmail(p, candidate));
        }
      } catch (err) {
        this.logger.warn(`Gemini personalization failed: ${(err as Error).message}`);
      }
    }

    if (openaiKey) {
      try {
        const parsed = await this.callOpenAiCompat(
          `${(llm?.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`,
          llm?.openaiModel || 'gpt-4o-mini',
          openaiKey,
          prompt,
        );
        const mapped = this.mapParsedItems(chunk, parsed, 'openai');
        if (mapped.length > 0) {
          const byId = new Map(mapped.map((m) => [m.prospectId, m]));
          return chunk.map((p) => byId.get(p.prospectId) ?? this.buildDeterministicEmail(p, candidate));
        }
      } catch (err) {
        this.logger.warn(`OpenAI personalization failed: ${(err as Error).message}`);
      }
    }

    // Tier 3: Claude Code CLI
    if (this.isClaudeCliAvailable()) {
      try {
        const parsed = await this.callClaudeCli(prompt);
        const mapped = this.mapParsedItems(chunk, parsed, 'claude-cli');
        if (mapped.length > 0) {
          const byId = new Map(mapped.map((m) => [m.prospectId, m]));
          return chunk.map((p) => byId.get(p.prospectId) ?? this.buildDeterministicEmail(p, candidate));
        }
      } catch (err) {
        this.logger.warn(`Claude CLI personalization failed: ${(err as Error).message}`);
      }
    }

    // Tier 4: Local Ollama
    try {
      const ollamaBase = (llm?.ollamaUrl || 'http://localhost:11434').replace(/\/$/, '');
      const parsed = await this.callOpenAiCompat(
        `${ollamaBase}/v1/chat/completions`,
        llm?.ollamaModel || 'qwen3:8b',
        null,
        prompt,
        true,
      );
      const mapped = this.mapParsedItems(chunk, parsed, 'ollama');
      if (mapped.length > 0) {
        const byId = new Map(mapped.map((m) => [m.prospectId, m]));
        return chunk.map((p) => byId.get(p.prospectId) ?? this.buildDeterministicEmail(p, candidate));
      }
    } catch (err) {
      this.logger.debug(`Ollama personalization skipped: ${(err as Error).message}`);
    }

    // Tier 5: Profile-driven deterministic fallback (zero hardcoded past-user text)
    return chunk.map((p) => this.buildDeterministicEmail(p, candidate));
  }

  private buildBatchPrompt(chunk: Prospect[], candidate: CandidateOutreachContext): string {
    const prospectCards = chunk.map((p) => ({
      prospectId: p.prospectId,
      recipientName: p.name,
      greetingFirstName: p.firstName,
      recipientTitle: p.title,
      companyName: p.companyName,
      roleHiringFor: p.roleHiringFor,
      location: p.locationText,
      techStack: p.techStack,
      hiringContext: p.contextSnippet,
    }));

    return `${buildSystemInstructions(candidate)}

CANDIDATE PROFILE:
${candidate.promptProfileText}

PROSPECTS TO WRITE EMAILS FOR (${chunk.length}):
${JSON.stringify(prospectCards, null, 2)}

Return a JSON array of ${chunk.length} objects: [{"prospectId":"...","subject":"...","body":"..."}]`;
  }

  private async callAnthropicApi(prompt: string, apiKey: string): Promise<Array<Record<string, unknown>>> {
    const model = process.env.OUTREACH_CLAUDE_MODEL ?? 'claude-sonnet-4-20250514';
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(45_000),
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2500,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { content?: Array<{ text?: string }> };
    const text = data.content?.map((c) => c.text ?? '').join('') ?? '';
    return this.extractJsonArray(text);
  }

  private async callOpenAiCompat(
    endpoint: string,
    model: string,
    apiKey: string | null,
    prompt: string,
    disableThink = false,
  ): Promise<Array<Record<string, unknown>>> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
    const body: Record<string, unknown> = {
      model,
      max_tokens: 2500,
      temperature: 0.4,
      stream: false,
      messages: [{ role: 'user', content: prompt }],
    };
    if (disableThink) body.think = false;

    const res = await fetch(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(45_000),
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content ?? '';
    return this.extractJsonArray(raw);
  }

  private async callClaudeCli(prompt: string): Promise<Array<Record<string, unknown>>> {
    const env = { ...process.env };
    delete env.CLAUDECODE;

    const stdout = await new Promise<string>((resolve, reject) => {
      const child = spawn('claude', ['-p', '--output-format', 'text'], {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let out = '';
      let err = '';
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        reject(new Error('Claude CLI timed out after 90s'));
      }, 90_000);

      child.stdout.on('data', (d: Buffer) => {
        out += d.toString('utf8');
      });
      child.stderr.on('data', (d: Buffer) => {
        err += d.toString('utf8');
      });
      child.on('error', (e) => {
        clearTimeout(timer);
        reject(e);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0 && !out.trim()) {
          reject(new Error(`Claude CLI exited ${code}: ${err.slice(0, 300)}`));
        } else {
          resolve(out);
        }
      });

      child.stdin.write(prompt);
      child.stdin.end();
    });

    return this.extractJsonArray(stdout);
  }

  private extractJsonArray(rawText: string): Array<Record<string, unknown>> {
    const cleaned = rawText
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();

    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start === -1 || end <= start) {
      throw new Error(`No JSON array found in LLM output: ${cleaned.slice(0, 160)}`);
    }
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (!Array.isArray(parsed)) {
      throw new Error('Parsed LLM JSON was not an array');
    }
    return parsed as Array<Record<string, unknown>>;
  }

  private mapParsedItems(
    chunk: Prospect[],
    parsed: Array<Record<string, unknown>>,
    provider: string,
  ): PersonalizedEmailOutput[] {
    const byId = new Map<string, Record<string, unknown>>();
    for (const row of parsed) {
      if (typeof row.prospectId === 'string') {
        byId.set(row.prospectId, row);
      }
    }

    const out: PersonalizedEmailOutput[] = [];
    for (let idx = 0; idx < chunk.length; idx++) {
      const p = chunk[idx]!;
      const row = byId.get(p.prospectId) ?? parsed[idx];
      if (!row) continue;
      const subject = typeof row.subject === 'string' ? row.subject.trim() : '';
      const body = typeof row.body === 'string' ? row.body.trim() : '';
      if (!subject || !body) continue;
      out.push({
        prospectId: p.prospectId,
        subject,
        body,
        llmProvider: provider,
      });
    }
    return out;
  }

  buildDeterministicEmail(
    prospect: Prospect,
    candidate: CandidateOutreachContext,
  ): PersonalizedEmailOutput {
    const topWork = candidate.workHighlights.slice(0, 2).join(' ');
    const topProject = candidate.projects[0]
      ? `I also built ${candidate.projects[0].name}${candidate.projects[0].technologies.length ? ` (${candidate.projects[0].technologies.slice(0, 4).join(', ')})` : ''}: ${candidate.projects[0].description}`
      : '';
    const skillSnippet = candidate.topSkills.length
      ? candidate.topSkills.slice(0, 5).join(', ')
      : candidate.targetRoles.slice(0, 2).join(', ');

    const experienceSentence =
      topWork ||
      candidate.professionalSummary ||
      (skillSnippet ? `My background centers on ${skillSnippet}.` : `I'm exploring ${prospect.roleHiringFor} opportunities.`);

    const roleTag = candidate.currentCompany
      ? `${candidate.currentTitle ?? 'SWE'} @ ${candidate.currentCompany}`
      : candidate.targetRoles[0] ?? 'Candidate';

    const subject = `${prospect.roleHiringFor} at ${prospect.companyName} — ${candidate.fullName} (${roleTag})`;

    const links = [
      candidate.portfolioUrl ? `Portfolio: ${candidate.portfolioUrl}` : null,
      candidate.githubUrl ? `GitHub: ${candidate.githubUrl}` : null,
      candidate.linkedInUrl ? `LinkedIn: ${candidate.linkedInUrl}` : null,
    ].filter((l): l is string => Boolean(l));

    const body = [
      `Hi ${prospect.firstName},`,
      ``,
      `Saw that ${prospect.companyName} is hiring for ${prospect.roleHiringFor}${prospect.techStack.length ? ` (${prospect.techStack.slice(0, 4).join(', ')})` : ''} and wanted to reach out directly.`,
      ``,
      [experienceSentence, topProject].filter(Boolean).join(' '),
      ``,
      `If you're still looking for someone who can contribute quickly to the team, I'd love to share my resume or jump on a quick 15-minute chat.`,
      ``,
      `Best,`,
      `${candidate.fullName}`,
      ...links,
    ].join('\n');

    return {
      prospectId: prospect.prospectId,
      subject,
      body,
      llmProvider: 'deterministic-fallback',
    };
  }
}
