import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export type LlmProviderChoice = 'auto' | 'ollama' | 'anthropic' | 'gemini' | 'openai' | 'claude-cli';

export interface LlmSettings {
  provider: LlmProviderChoice;
  ollamaUrl: string;
  ollamaModel: string;
  anthropicApiKey: string;
  anthropicModel: string;
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  openaiBaseUrl: string;
  openaiModel: string;
}

export interface GmailSettings {
  user: string;
  appPassword: string;
}

export interface ExploratorySettings {
  exploriumApiKey: string;
}

export interface AppSettingsSnapshot {
  llm: LlmSettings;
  gmail: GmailSettings;
  explorium: ExploratorySettings;
}

export interface MaskedAppSettings {
  llm: Omit<LlmSettings, 'anthropicApiKey' | 'geminiApiKey' | 'openaiApiKey'> & {
    anthropicApiKeySet: boolean;
    anthropicApiKeyMasked: string;
    geminiApiKeySet: boolean;
    geminiApiKeyMasked: string;
    openaiApiKeySet: boolean;
    openaiApiKeyMasked: string;
  };
  gmail: {
    user: string;
    appPasswordSet: boolean;
    appPasswordMasked: string;
  };
  explorium: {
    exploriumApiKeySet: boolean;
    exploriumApiKeyMasked: string;
  };
}

export interface UpdateAppSettingsInput {
  llm?: Partial<LlmSettings>;
  gmail?: Partial<GmailSettings>;
  explorium?: Partial<ExploratorySettings>;
}

const SETTINGS_KEY_LLM = 'llm_settings';
const SETTINGS_KEY_GMAIL = 'gmail_settings';
const SETTINGS_KEY_EXPLORIUM = 'explorium_settings';

function maskSecret(val: string): string {
  const trimmed = (val ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 6) return '••••••';
  return `${trimmed.slice(0, 3)}••••${trimmed.slice(-3)}`;
}

@Injectable()
export class SettingsService {
  constructor(private readonly db: DatabaseService) {}

  getResolvedSettings(): AppSettingsSnapshot {
    const savedLlm = this.db.getSetting<Partial<LlmSettings>>(SETTINGS_KEY_LLM) ?? {};
    const savedGmail = this.db.getSetting<Partial<GmailSettings>>(SETTINGS_KEY_GMAIL) ?? {};
    const savedExp = this.db.getSetting<Partial<ExploratorySettings>>(SETTINGS_KEY_EXPLORIUM) ?? {};

    return {
      llm: {
        provider: savedLlm.provider ?? 'auto',
        ollamaUrl: (savedLlm.ollamaUrl ?? process.env.OLLAMA_URL ?? 'http://localhost:11434').trim(),
        ollamaModel: (savedLlm.ollamaModel ?? process.env.OLLAMA_MODEL ?? 'qwen3:8b').trim(),
        anthropicApiKey: (savedLlm.anthropicApiKey ?? process.env.ANTHROPIC_API_KEY ?? '').trim(),
        anthropicModel: (savedLlm.anthropicModel ?? process.env.ANTHROPIC_MODEL ?? 'claude-haiku-4-5-20251001').trim(),
        geminiApiKey: (savedLlm.geminiApiKey ?? process.env.GEMINI_API_KEY ?? '').trim(),
        geminiModel: (savedLlm.geminiModel ?? process.env.GEMINI_MODEL ?? 'gemini-2.5-flash').trim(),
        openaiApiKey: (savedLlm.openaiApiKey ?? process.env.OPENAI_API_KEY ?? '').trim(),
        openaiBaseUrl: (savedLlm.openaiBaseUrl ?? process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').trim(),
        openaiModel: (savedLlm.openaiModel ?? process.env.OPENAI_MODEL ?? 'gpt-4o-mini').trim(),
      },
      gmail: {
        user: (savedGmail.user ?? process.env.GMAIL_USER ?? '').trim(),
        appPassword: (savedGmail.appPassword ?? process.env.GMAIL_APP_PASSWORD ?? '').trim(),
      },
      explorium: {
        exploriumApiKey: (savedExp.exploriumApiKey ?? process.env.EXPLORIUM_API_KEY ?? '').trim(),
      },
    };
  }

  getMaskedSettings(): MaskedAppSettings {
    const s = this.getResolvedSettings();
    return {
      llm: {
        provider: s.llm.provider,
        ollamaUrl: s.llm.ollamaUrl,
        ollamaModel: s.llm.ollamaModel,
        anthropicModel: s.llm.anthropicModel,
        geminiModel: s.llm.geminiModel,
        openaiBaseUrl: s.llm.openaiBaseUrl,
        openaiModel: s.llm.openaiModel,
        anthropicApiKeySet: Boolean(s.llm.anthropicApiKey),
        anthropicApiKeyMasked: maskSecret(s.llm.anthropicApiKey),
        geminiApiKeySet: Boolean(s.llm.geminiApiKey),
        geminiApiKeyMasked: maskSecret(s.llm.geminiApiKey),
        openaiApiKeySet: Boolean(s.llm.openaiApiKey),
        openaiApiKeyMasked: maskSecret(s.llm.openaiApiKey),
      },
      gmail: {
        user: s.gmail.user,
        appPasswordSet: Boolean(s.gmail.appPassword),
        appPasswordMasked: maskSecret(s.gmail.appPassword),
      },
      explorium: {
        exploriumApiKeySet: Boolean(s.explorium.exploriumApiKey),
        exploriumApiKeyMasked: maskSecret(s.explorium.exploriumApiKey),
      },
    };
  }

  updateSettings(input: UpdateAppSettingsInput): MaskedAppSettings {
    if (input.llm) {
      const prev = this.db.getSetting<Partial<LlmSettings>>(SETTINGS_KEY_LLM) ?? {};
      const next: Partial<LlmSettings> = { ...prev };
      if (input.llm.provider !== undefined) next.provider = input.llm.provider;
      if (input.llm.ollamaUrl !== undefined) next.ollamaUrl = input.llm.ollamaUrl.trim();
      if (input.llm.ollamaModel !== undefined) next.ollamaModel = input.llm.ollamaModel.trim();
      if (input.llm.anthropicModel !== undefined) next.anthropicModel = input.llm.anthropicModel.trim();
      if (input.llm.geminiModel !== undefined) next.geminiModel = input.llm.geminiModel.trim();
      if (input.llm.openaiBaseUrl !== undefined) next.openaiBaseUrl = input.llm.openaiBaseUrl.trim();
      if (input.llm.openaiModel !== undefined) next.openaiModel = input.llm.openaiModel.trim();
      if (input.llm.anthropicApiKey !== undefined && !input.llm.anthropicApiKey.includes('••••')) {
        next.anthropicApiKey = input.llm.anthropicApiKey.trim();
      }
      if (input.llm.geminiApiKey !== undefined && !input.llm.geminiApiKey.includes('••••')) {
        next.geminiApiKey = input.llm.geminiApiKey.trim();
      }
      if (input.llm.openaiApiKey !== undefined && !input.llm.openaiApiKey.includes('••••')) {
        next.openaiApiKey = input.llm.openaiApiKey.trim();
      }
      this.db.setSetting(SETTINGS_KEY_LLM, next);
    }

    if (input.gmail) {
      const prev = this.db.getSetting<Partial<GmailSettings>>(SETTINGS_KEY_GMAIL) ?? {};
      const next: Partial<GmailSettings> = { ...prev };
      if (input.gmail.user !== undefined) next.user = input.gmail.user.trim();
      if (input.gmail.appPassword !== undefined && !input.gmail.appPassword.includes('••••')) {
        next.appPassword = input.gmail.appPassword.trim();
      }
      this.db.setSetting(SETTINGS_KEY_GMAIL, next);
    }

    if (input.explorium) {
      const prev = this.db.getSetting<Partial<ExploratorySettings>>(SETTINGS_KEY_EXPLORIUM) ?? {};
      const next: Partial<ExploratorySettings> = { ...prev };
      if (input.explorium.exploriumApiKey !== undefined && !input.explorium.exploriumApiKey.includes('••••')) {
        next.exploriumApiKey = input.explorium.exploriumApiKey.trim();
      }
      this.db.setSetting(SETTINGS_KEY_EXPLORIUM, next);
    }

    return this.getMaskedSettings();
  }
}
