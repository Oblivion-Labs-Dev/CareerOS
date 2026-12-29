import { Injectable, Logger } from '@nestjs/common';
import { execFileSync, spawn } from 'child_process';
import { Prospect } from '../models/outreach.models';
import { CandidateOutreachContext } from './candidate-context.service';

export interface PersonalizedEmailOutput {
  prospectId: string;
  subject: string;
  body: string;
  llmProvider: string;
}

const SYSTEM_INSTRUCTIONS = `You write concise, authentic cold outreach emails from Software Engineer Sumeet Suryawanshi to real hiring managers, founders, and recruiters.

STRICT RULES:
- Return ONLY a valid JSON array matching the schema: [{"prospectId":"...","subject":"...","body":"..."}].
- No markdown fences, no commentary, no extra keys.
- Every email MUST be 110–150 words, plain text (no markdown bolding/bullets), warm and direct engineer-to-engineer tone.
- NEVER use clichés ("I hope this email finds you well", "I am writing to express my interest", "synergy", "passionate self-starter").
- Reference the specific company, role they are hiring for, and relevant tech/problem from their posting.
- Sumeet is targeting SDE 1 / SDE 2 / Software Engineer / Backend / Full-Stack / AI Engineer IC roles (2–3 years of experience). Always pitch him as a strong hands-on individual contributor engineer — never pitch him for Product Manager, Project Manager, TPM, or management roles.
- Ground every claim strictly in Sumeet's real profile below (never invent metrics, employers, or skills).
- Highlight 1–2 concrete Microsoft / project achievements that best match their stack.
- Include Sumeet's links naturally at the bottom: Portfolio, GitHub, and LinkedIn.`;

@Injectable()
export class EmailPersonalizerService {
  private readonly logger = new Logger(EmailPersonalizerService.name);
  private claudeCliChecked = false;
  private claudeCliAvailable = false;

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

    // Tier 1: Anthropic REST API (if ANTHROPIC_API_KEY is configured)
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (apiKey) {
      try {
        const parsed = await this.callAnthropicApi(prompt, apiKey);
        const mapped = this.mapParsedItems(chunk, parsed, 'anthropic-api');
        if (mapped.length === chunk.length) return mapped;
      } catch (err) {
        this.logger.warn(`Anthropic API personalization failed: ${(err as Error).message}`);
      }
    }

    // Tier 2: Claude Code CLI (`claude -p`, uses user's Claude Pro plan)
    if (this.isClaudeCliAvailable()) {
      try {
        const parsed = await this.callClaudeCli(prompt);
        const mapped = this.mapParsedItems(chunk, parsed, 'claude-cli');
        if (mapped.length === chunk.length) return mapped;
        if (mapped.length > 0) {
          const byId = new Map(mapped.map((m) => [m.prospectId, m]));
          return chunk.map((p) => byId.get(p.prospectId) ?? this.buildDeterministicEmail(p, candidate));
        }
      } catch (err) {
        this.logger.warn(`Claude CLI personalization failed: ${(err as Error).message}`);
      }
    }

    // Tier 3: Local Ollama (`qwen3:8b`)
    try {
      const parsed = await this.callOllama(prompt);
      const mapped = this.mapParsedItems(chunk, parsed, 'ollama-qwen3');
      if (mapped.length > 0) {
        const byId = new Map(mapped.map((m) => [m.prospectId, m]));
        return chunk.map((p) => byId.get(p.prospectId) ?? this.buildDeterministicEmail(p, candidate));
      }
    } catch (err) {
      this.logger.debug(`Ollama personalization skipped: ${(err as Error).message}`);
    }

    // Tier 4: Deterministic stack-matched fallback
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

    return `${SYSTEM_INSTRUCTIONS}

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
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    }
    const data = (await res.json()) as { content?: Array<{ text?: string }> };
    const text = data.content?.map((c) => c.text ?? '').join('') ?? '';
    return this.extractJsonArray(text);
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

  private async callOllama(prompt: string): Promise<Array<Record<string, unknown>>> {
    const res = await fetch('http://localhost:11434/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(45_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'qwen3:8b',
        max_tokens: 2500,
        temperature: 0.4,
        stream: false,
        think: false,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content ?? '';
    return this.extractJsonArray(raw);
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

  private buildDeterministicEmail(
    prospect: Prospect,
    candidate: CandidateOutreachContext,
  ): PersonalizedEmailOutput {
    const stackStr = prospect.techStack.join(' ').toLowerCase();
    const isFrontendOrReact = /\b(react|next\.js|typescript|frontend|full[\s-]?stack)\b/i.test(
      `${stackStr} ${prospect.roleHiringFor}`,
    );
    const isAi = /\b(ai|llm|ml|python)\b/i.test(`${stackStr} ${prospect.contextSnippet}`);

    const achievementLine = isAi
      ? 'At Microsoft (MS CS, ASU), I built an agentic AI capacity assistant that cut review time by 83% alongside CapacityFlow, a Durable Task Framework orchestration service across ~100 VMSS nodes.'
      : 'At Microsoft (MS CS, ASU), I built the ARN Infrastructure Model used by 9 internal orchestration tools (cutting integration lookups from 20–30s to sub-second) and CapacityFlow, a distributed orchestration service.';

    const projectLine = isFrontendOrReact
      ? `Outside work, I built Velocity (TypeScript/Node.js real-time dispatch engine) and Optika (React/TypeScript algorithm visualizer).`
      : `Outside work, I built Velocity (TypeScript/Node.js distributed dispatch simulator) and Dawgzonline (AWS CDK/Lambda/SQS/DynamoDB ops tooling).`;

    const subject = `${prospect.roleHiringFor} at ${prospect.companyName} — Sumeet Suryawanshi (Microsoft SWE)`;

    const body = [
      `Hi ${prospect.firstName},`,
      ``,
      `Saw that ${prospect.companyName} is hiring for ${prospect.roleHiringFor}${prospect.techStack.length ? ` (${prospect.techStack.slice(0, 4).join(', ')})` : ''} and wanted to reach out directly.`,
      ``,
      `${achievementLine} ${projectLine}`,
      ``,
      `If you're still looking for someone who can ship across backend/cloud infrastructure and full-stack TypeScript systems, I'd love to share more or jump on a quick 15-minute chat.`,
      ``,
      `Best,`,
      `${candidate.fullName}`,
      `Portfolio: ${candidate.portfolioUrl}`,
      `GitHub: ${candidate.githubUrl}`,
      `LinkedIn: ${candidate.linkedInUrl}`,
    ].join('\n');

    return {
      prospectId: prospect.prospectId,
      subject,
      body,
      llmProvider: 'deterministic-fallback',
    };
  }
}
