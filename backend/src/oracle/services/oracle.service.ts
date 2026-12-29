import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { execFileSync, spawn } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import type {
  QuestionBatchContext,
  QuestionBatchItem,
  QuestionBatchResult,
} from '../interfaces/question-batch.interface';

const OLLAMA_BASE_URL = 'http://localhost:11434';
const MODEL = 'qwen3:8b';
const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_MODEL = 'claude-haiku-4-5-20251001';
const MAX_TOKENS = 900;

const PLACEHOLDER_RE = /^(?:null|none|unknown|n\/a|na|ask user|cannot answer|not provided|unavailable|not specified)$/i;

const SYSTEM_PROMPT = `You are a job application assistant filling out application forms on behalf of a candidate.

Given the candidate's complete resume, education, work history, skills, projects, and standing preferences along with a list of form questions, write concise, honest, accurate answers.

RULES:
- Return ONLY a valid JSON object.
- Each key MUST be exactly the question label text as given (copy it verbatim).
- Answer every question that CAN be answered truthfully from the resume, education (e.g., graduation date May 2025 -> "Spring 2025 or earlier", GPA 3.7), work history, skills, projects, or standing preferences.
- Never invent credentials, technologies, employee referrals, clearance IDs, or private details not present in the profile.
- CRITICAL: If a question asks for information NOT in the profile and NOT reasonably inferable from the resume/preferences (e.g., name of an internal employee who referred them, clearance number, portfolio password, or private company-specific context), set its value to null or omit that key so the user is asked directly.
- For open-ended questions: 2–4 sentences grounded in real work history.
- For yes/no questions: answer exactly "Yes" or "No".
- For numeric questions (years of experience, salary, GPA): plain number only.
- For multiple-choice / select / radio / combobox questions: pick the EXACT verbatim text of the single best matching provided option.
- Do not include any thinking, reasoning, markdown, or commentary — ONLY the JSON object.`;

function loadAnthropicKeyFromEnvFiles(): string | null {
  const candidates = [
    join(process.cwd(), '.env'),
    join(process.cwd(), 'backend', '.env'),
    join(process.cwd(), '..', '.env'),
  ];
  for (const p of candidates) {
    if (!existsSync(p)) continue;
    try {
      const lines = readFileSync(p, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const m = /^ANTHROPIC_API_KEY\s*=\s*(.+)$/.exec(trimmed);
        if (m?.[1]) {
          return m[1].trim().replace(/^['"]|['"]$/g, '');
        }
      }
    } catch {
      // ignore unreadable .env
    }
  }
  return null;
}

@Injectable()
export class OracleService implements OnModuleInit {
  private readonly logger = new Logger(OracleService.name);
  private ollamaAvailable = false;
  private anthropicApiKey: string | null = null;
  private claudeCliAvailable = false;

  async onModuleInit() {
    this.anthropicApiKey = process.env.ANTHROPIC_API_KEY?.trim() || loadAnthropicKeyFromEnvFiles();
    if (this.anthropicApiKey) {
      this.logger.log(`Oracle ready — Anthropic Messages API (${ANTHROPIC_MODEL})`);
    }

    try {
      execFileSync('which', ['claude'], { stdio: 'ignore' });
      this.claudeCliAvailable = true;
    } catch {
      this.claudeCliAvailable = false;
    }

    try {
      const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        this.ollamaAvailable = true;
        this.logger.log(`Oracle ready — Ollama (${MODEL}) at ${OLLAMA_BASE_URL}`);
      } else {
        this.logger.warn(`Ollama responded ${res.status} — Stage 4 Ollama disabled`);
      }
    } catch {
      this.logger.warn(`Ollama not reachable at ${OLLAMA_BASE_URL} — Stage 4 Ollama disabled`);
    }

    if (this.claudeCliAvailable) {
      this.logger.log('Oracle fallback ready — Claude CLI (claude -p)');
    }
  }

  get available(): boolean {
    return this.ollamaAvailable || Boolean(this.anthropicApiKey) || this.claudeCliAvailable;
  }

  async batchAnswer(
    questions: QuestionBatchItem[],
    context: QuestionBatchContext,
  ): Promise<QuestionBatchResult> {
    const result: QuestionBatchResult = new Map();
    if (!this.available || questions.length === 0) return result;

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

    // Tier 1: Local Ollama native /api/chat (honors think:false on qwen3; fast, zero cost)
    if (this.ollamaAvailable) {
      try {
        const res = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: MODEL,
            stream: false,
            think: false,
            format: 'json',
            options: {
              temperature: 0.2,
              num_predict: MAX_TOKENS,
            },
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: userPrompt },
            ],
          }),
          signal: AbortSignal.timeout(45_000),
        });

        if (res.ok) {
          const data = (await res.json()) as { message?: { content?: string } };
          const raw = data.message?.content?.trim() ?? '';
          this.parseIntoResult(raw, questions, result);
          if (result.size > 0) {
            this.logger.log(`Oracle (Ollama) answered ${result.size}/${questions.length} questions for ${context.companyName}`);
            return result;
          }
        } else {
          this.logger.warn(`Oracle Ollama HTTP ${res.status}: ${await res.text()}`);
        }
      } catch (err) {
        this.logger.warn(`Oracle Ollama batch call failed: ${(err as Error).message}`);
      }
    }

    // Tier 2: Anthropic Messages API (fast, accurate resume reasoning)
    if (this.anthropicApiKey) {
      try {
        const res = await fetch(ANTHROPIC_API_URL, {
          method: 'POST',
          headers: {
            'x-api-key': this.anthropicApiKey,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: ANTHROPIC_MODEL,
            max_tokens: MAX_TOKENS,
            temperature: 0.2,
            system: SYSTEM_PROMPT,
            messages: [{ role: 'user', content: userPrompt }],
          }),
          signal: AbortSignal.timeout(30_000),
        });

        if (res.ok) {
          const data = (await res.json()) as { content?: Array<{ type?: string; text?: string }> };
          const raw = (data.content ?? [])
            .filter((b) => b.type === 'text' && b.text)
            .map((b) => b.text)
            .join('\n')
            .trim();
          this.parseIntoResult(raw, questions, result);
          if (result.size > 0) {
            this.logger.log(
              `Oracle (Anthropic) answered ${result.size}/${questions.length} questions for ${context.companyName}`,
            );
            return result;
          }
        } else {
          this.logger.warn(`Oracle Anthropic HTTP ${res.status}: ${await res.text()}`);
        }
      } catch (err) {
        this.logger.warn(`Oracle Anthropic batch call failed: ${(err as Error).message}`);
      }
    }

    // Tier 3: Claude CLI fallback if Ollama & Anthropic API returned empty
    if (this.claudeCliAvailable) {
      try {
        const raw = await this.callClaudeCli(`${SYSTEM_PROMPT}\n\n${userPrompt}`);
        this.parseIntoResult(raw, questions, result);
        this.logger.log(`Oracle (Claude CLI) answered ${result.size}/${questions.length} questions for ${context.companyName}`);
      } catch (err) {
        this.logger.warn(`Oracle Claude CLI fallback failed: ${(err as Error).message}`);
      }
    }

    return result;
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

    const parsed: Record<string, unknown> = JSON.parse(raw);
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
