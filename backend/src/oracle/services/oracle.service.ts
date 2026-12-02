import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { execFileSync, spawn } from 'child_process';
import { SettingsService } from '../../settings/settings.service';
import type {
  QuestionBatchContext,
  QuestionBatchItem,
  QuestionBatchResult,
} from '../interfaces/question-batch.interface';

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const GEMINI_OPENAI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const MAX_TOKENS = 900;

const PLACEHOLDER_RE = /^(?:null|none|unknown|n\/a|na|ask user|cannot answer|not provided|unavailable|not specified)$/i;

const SYSTEM_PROMPT = `You are a job application assistant filling out application forms on behalf of a candidate.

Given the candidate's complete resume, education, work history, skills, projects, and preferences along with a list of form questions, write concise, honest, accurate answers.

RULES:
- Return ONLY a valid JSON object.
- Each key MUST be exactly the question label text as given (copy it verbatim).
- Answer every question that CAN be answered truthfully from the candidate's profile, resume, education, work history, skills, projects, or preferences.
- Never invent credentials, technologies, employee referrals, clearance IDs, or private details not present in the profile.
- CRITICAL: If a question asks for information NOT in the profile and NOT reasonably inferable from the resume/preferences (e.g., internal referrer name, clearance ID, portfolio password, or private company-specific context), set its value to null or omit that key so the candidate is asked directly.
- For open-ended questions: 2–4 sentences grounded in real work history.
- For yes/no questions: answer exactly "Yes" or "No".
- For numeric questions (years of experience, salary, GPA): plain number only.
- For multiple-choice / select / radio / combobox questions: pick the EXACT verbatim text of the single best matching provided option.
- Do not include any thinking, reasoning, markdown, or commentary — ONLY the JSON object.`;

export interface AgentProviderStatus {
  preferred: string;
  ollama: boolean;
  ollamaUrl: string;
  ollamaModel: string;
  claudeCli: boolean;
  agyCli: boolean;
  codexCli: boolean;
  anthropic: boolean;
  gemini: boolean;
  openai: boolean;
}

@Injectable()
export class OracleService implements OnModuleInit {
  private readonly logger = new Logger(OracleService.name);
  private ollamaAvailable = false;
  private claudeCliAvailable = false;
  private agyCliAvailable = false;
  private codexCliAvailable = false;

  constructor(@Optional() private readonly settingsService?: SettingsService) {}

  private hasCliBinary(bin: string): boolean {
    try {
      execFileSync('which', [bin], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  }

  async onModuleInit() {
    this.claudeCliAvailable = this.hasCliBinary('claude');
    this.agyCliAvailable = this.hasCliBinary('agy');
    this.codexCliAvailable = this.hasCliBinary('codex');

    const llm = this.getLlmConfig();
    try {
      const res = await fetch(`${llm.ollamaUrl.replace(/\/$/, '')}/v1/models`, {
        signal: AbortSignal.timeout(2500),
      });
      this.ollamaAvailable = res.ok;
    } catch {
      this.ollamaAvailable = false;
    }

    this.logger.log(
      `Oracle ready [preferred=${llm.provider}, ollama=${this.ollamaAvailable}, anthropic=${Boolean(llm.anthropicApiKey)}, gemini=${Boolean(llm.geminiApiKey)}, openai=${Boolean(llm.openaiApiKey)}, claudeCli=${this.claudeCliAvailable}, agyCli=${this.agyCliAvailable}, codexCli=${this.codexCliAvailable}]`,
    );
  }

  getProviderStatus(): AgentProviderStatus {
    const llm = this.getLlmConfig();
    return {
      preferred: llm.provider,
      ollama: this.ollamaAvailable,
      ollamaUrl: llm.ollamaUrl,
      ollamaModel: llm.ollamaModel,
      claudeCli: this.claudeCliAvailable,
      agyCli: this.agyCliAvailable,
      codexCli: this.codexCliAvailable,
      anthropic: Boolean(llm.anthropicApiKey),
      gemini: Boolean(llm.geminiApiKey),
      openai: Boolean(llm.openaiApiKey),
    };
  }

  private getLlmConfig() {
    if (this.settingsService) {
      return this.settingsService.getResolvedSettings().llm;
    }
    return {
      provider: 'auto' as const,
      ollamaUrl: (process.env.OLLAMA_URL ?? 'http://localhost:11434').trim(),
      ollamaModel: (process.env.OLLAMA_MODEL ?? 'qwen3:8b').trim(),
      anthropicApiKey: (process.env.ANTHROPIC_API_KEY ?? '').trim(),
      anthropicModel: (process.env.ANTHROPIC_MODEL ?? 'claude-haiku-4-5-20251001').trim(),
      geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
      geminiModel: (process.env.GEMINI_MODEL ?? 'gemini-2.5-flash').trim(),
      openaiApiKey: (process.env.OPENAI_API_KEY ?? '').trim(),
      openaiBaseUrl: (process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').trim(),
      openaiModel: (process.env.OPENAI_MODEL ?? 'gpt-4o-mini').trim(),
    };
  }

  get available(): boolean {
    const llm = this.getLlmConfig();
    return (
      this.ollamaAvailable ||
      Boolean(llm.anthropicApiKey) ||
      Boolean(llm.geminiApiKey) ||
      Boolean(llm.openaiApiKey) ||
      this.claudeCliAvailable
    );
  }

  async batchAnswer(
    questions: QuestionBatchItem[],
    context: QuestionBatchContext,
  ): Promise<QuestionBatchResult> {
    const result: QuestionBatchResult = new Map();
    if (!this.available || questions.length === 0) return result;

    const llm = this.getLlmConfig();
    const questionList = questions
      .map((q) => {
        let line = `- [${q.fieldType}] "${q.fieldLabel}"${q.required ? ' (required)' : ''}`;
        if (q.options && q.options.length > 0) {
          line += ` [pick one: ${q.options.map((o) => `"${o}"`).join(', ')}]`;
        }
        return line;
      })
      .join('\n');

    const userPrompt = `Candidate Profile:
${context.profileSummary}

Applying for: ${context.jobTitle} at ${context.companyName}

Form questions — return a JSON object where each key is the EXACT question label as written below (or null/omitted if it cannot be answered from the profile):
${questionList}`;

    const order: Array<'ollama' | 'anthropic' | 'gemini' | 'openai' | 'claude-cli'> =
      llm.provider !== 'auto'
        ? [
            llm.provider,
            ...(['ollama', 'anthropic', 'gemini', 'openai', 'claude-cli'] as const).filter(
              (p) => p !== llm.provider,
            ),
          ]
        : ['ollama', 'anthropic', 'gemini', 'openai', 'claude-cli'];

    for (const provider of order) {
      if (provider === 'ollama' && this.ollamaAvailable) {
        await this.tryOpenAiCompat(
          `${llm.ollamaUrl.replace(/\/$/, '')}/v1/chat/completions`,
          llm.ollamaModel,
          null,
          userPrompt,
          questions,
          result,
          { think: false, timeoutMs: 15_000, label: 'Ollama' },
        );
      } else if (provider === 'anthropic' && llm.anthropicApiKey) {
        await this.tryAnthropic(llm.anthropicApiKey, llm.anthropicModel, userPrompt, questions, result);
      } else if (provider === 'gemini' && llm.geminiApiKey) {
        await this.tryOpenAiCompat(
          GEMINI_OPENAI_URL,
          llm.geminiModel,
          llm.geminiApiKey,
          userPrompt,
          questions,
          result,
          { timeoutMs: 20_000, label: 'Gemini' },
        );
      } else if (provider === 'openai' && llm.openaiApiKey) {
        await this.tryOpenAiCompat(
          `${llm.openaiBaseUrl.replace(/\/$/, '')}/chat/completions`,
          llm.openaiModel,
          llm.openaiApiKey,
          userPrompt,
          questions,
          result,
          { timeoutMs: 20_000, label: 'OpenAI' },
        );
      } else if (provider === 'claude-cli' && this.claudeCliAvailable) {
        try {
          const raw = await this.callClaudeCli(`${SYSTEM_PROMPT}\n\n${userPrompt}`);
          this.parseIntoResult(raw, questions, result);
          if (result.size > 0) {
            this.logger.log(`Oracle (Claude CLI) answered ${result.size}/${questions.length} for ${context.companyName}`);
          }
        } catch (err) {
          this.logger.warn(`Oracle Claude CLI failed: ${(err as Error).message}`);
        }
      }

      if (result.size > 0) return result;
    }

    return result;
  }

  private async tryOpenAiCompat(
    endpoint: string,
    model: string,
    apiKey: string | null,
    userPrompt: string,
    questions: QuestionBatchItem[],
    result: QuestionBatchResult,
    opts: { think?: boolean; timeoutMs: number; label: string },
  ): Promise<void> {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

      const body: Record<string, unknown> = {
        model,
        max_tokens: MAX_TOKENS,
        temperature: 0.2,
        stream: false,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
      };
      if (opts.think === false) body.think = false;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(opts.timeoutMs),
      });
      if (!res.ok) {
        this.logger.warn(`Oracle ${opts.label} HTTP ${res.status}`);
        return;
      }
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const raw = data.choices?.[0]?.message?.content?.trim() ?? '';
      this.parseIntoResult(raw, questions, result);
    } catch (err) {
      this.logger.warn(`Oracle ${opts.label} call failed: ${(err as Error).message}`);
    }
  }

  private async tryAnthropic(
    apiKey: string,
    model: string,
    userPrompt: string,
    questions: QuestionBatchItem[],
    result: QuestionBatchResult,
  ): Promise<void> {
    try {
      const res = await fetch(ANTHROPIC_API_URL, {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: MAX_TOKENS,
          temperature: 0.2,
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) {
        this.logger.warn(`Oracle Anthropic HTTP ${res.status}`);
        return;
      }
      const data = (await res.json()) as { content?: Array<{ type?: string; text?: string }> };
      const raw = (data.content ?? [])
        .filter((b) => b.type === 'text' && b.text)
        .map((b) => b.text)
        .join('\n')
        .trim();
      this.parseIntoResult(raw, questions, result);
    } catch (err) {
      this.logger.warn(`Oracle Anthropic call failed: ${(err as Error).message}`);
    }
  }

  private parseIntoResult(
    rawText: string,
    questions: QuestionBatchItem[],
    result: QuestionBatchResult,
  ): void {
    let raw = rawText
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();

    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start === -1 || end <= start) return;
    raw = raw.slice(start, end + 1);

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    const labelToAnswer = new Map<string, string>();
    for (const [key, answer] of Object.entries(parsed)) {
      if (answer === null || answer === undefined) continue;
      const str =
        typeof answer === 'string'
          ? answer.trim()
          : typeof answer === 'number' || typeof answer === 'boolean'
            ? String(answer)
            : '';
      if (!str || PLACEHOLDER_RE.test(str)) continue;
      labelToAnswer.set(key, str);
    }

    for (const q of questions) {
      const direct = labelToAnswer.get(q.fieldLabel);
      if (direct) {
        result.set(q.fieldLabel, direct);
        continue;
      }
      const lower = q.fieldLabel.toLowerCase();
      for (const [k, v] of labelToAnswer) {
        if (k.toLowerCase() === lower || k.toLowerCase().includes(lower) || lower.includes(k.toLowerCase())) {
          result.set(q.fieldLabel, v);
          break;
        }
      }
    }
  }

  private callClaudeCli(prompt: string): Promise<string> {
    const env = { ...process.env };
    delete env.CLAUDECODE;

    return new Promise<string>((resolve, reject) => {
      const child = spawn('claude', ['-p', '--output-format', 'text'], {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let out = '';
      let err = '';
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        reject(new Error('Claude CLI timed out after 35s'));
      }, 35_000);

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
          reject(new Error(`Claude CLI exited ${code}: ${err.slice(0, 200)}`));
        } else {
          resolve(out);
        }
      });

      child.stdin.write(prompt);
      child.stdin.end();
    });
  }
}
