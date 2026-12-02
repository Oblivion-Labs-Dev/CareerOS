import { useEffect, useState } from 'react';
import { KeyRound, Mail, Save, ShieldAlert, Sparkles } from 'lucide-react';
import {
  useAppSettings,
  useProfiles,
  useUpdateAppSettings,
  useUpdateProfile,
} from '../api/hooks';
import { LoadingSpinner, TopBar } from '../components/layout/Sidebar';
import { Button } from '../components/ui/Button';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { useTC } from '../lib/tc';
import { useToast } from '../lib/toast';
import { cn } from '../lib/utils';
import type { LlmProviderChoice, SeniorityLevel } from '../types';

const SENIORITY_OPTIONS: { id: SeniorityLevel; label: string }[] = [
  { id: 'intern', label: 'Intern' },
  { id: 'entry', label: 'Entry / New Grad' },
  { id: 'mid', label: 'Mid-Level' },
  { id: 'senior', label: 'Senior' },
  { id: 'staff', label: 'Staff / Principal' },
  { id: 'lead', label: 'Lead' },
  { id: 'manager', label: 'Manager' },
];

export function Settings() {
  const tc = useTC();
  const toast = useToast();
  const { data: settings, isLoading } = useAppSettings();
  const updateSettings = useUpdateAppSettings();
  const { data: profiles = [] } = useProfiles();
  const profile = profiles[0];
  const updateProfile = useUpdateProfile(profile?.candidateProfileId ?? '');

  const [llmForm, setLlmForm] = useState({
    provider: 'auto' as LlmProviderChoice,
    ollamaUrl: 'http://localhost:11434',
    ollamaModel: 'qwen3:8b',
    anthropicApiKey: '',
    geminiApiKey: '',
    openaiApiKey: '',
    exploriumApiKey: '',
  });

  const [gmailForm, setGmailForm] = useState({
    user: '',
    appPassword: '',
  });

  const [excludedCompaniesText, setExcludedCompaniesText] = useState('');
  const [targetSeniority, setTargetSeniority] = useState<SeniorityLevel[]>(['entry', 'mid']);

  useEffect(() => {
    if (settings) {
      setLlmForm({
        provider: settings.llm.provider,
        ollamaUrl: settings.llm.ollamaUrl,
        ollamaModel: settings.llm.ollamaModel,
        anthropicApiKey: settings.llm.anthropicApiKeyMasked,
        geminiApiKey: settings.llm.geminiApiKeyMasked,
        openaiApiKey: settings.llm.openaiApiKeyMasked,
        exploriumApiKey: settings.explorium.exploriumApiKeyMasked,
      });
      setGmailForm({
        user: settings.gmail.user,
        appPassword: settings.gmail.appPasswordMasked,
      });
    }
  }, [settings]);

  useEffect(() => {
    if (profile) {
      setExcludedCompaniesText((profile.excludedCompanies ?? []).join(', '));
      setTargetSeniority(profile.targetSeniorityLevels ?? ['entry', 'mid']);
    }
  }, [profile]);

  if (isLoading) {
    return (
      <div className="lg:ml-60 p-4 sm:p-6 xl:p-8">
        <TopBar title="Settings" subtitle="Integrations, credentials, and targeting guardrails" />
        <LoadingSpinner />
      </div>
    );
  }

  const handleSaveIntegrations = () => {
    updateSettings.mutate(
      {
        llm: {
          provider: llmForm.provider,
          ollamaUrl: llmForm.ollamaUrl,
          ollamaModel: llmForm.ollamaModel,
          anthropicApiKey: llmForm.anthropicApiKey,
          geminiApiKey: llmForm.geminiApiKey,
          openaiApiKey: llmForm.openaiApiKey,
        },
        gmail: {
          user: gmailForm.user,
          appPassword: gmailForm.appPassword,
        },
        explorium: {
          exploriumApiKey: llmForm.exploriumApiKey,
        },
      },
      {
        onSuccess: () => toast({ message: 'Integration settings saved', variant: 'success' }),
        onError: (err) => toast({ message: `Save failed: ${(err as Error).message}`, variant: 'error' }),
      },
    );
  };

  const handleSaveFilters = () => {
    if (!profile) return;
    const excludedCompanies = excludedCompaniesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    updateProfile.mutate(
      { excludedCompanies, targetSeniorityLevels: targetSeniority },
      {
        onSuccess: () => toast({ message: 'Targeting guardrails updated', variant: 'success' }),
        onError: (err) => toast({ message: `Update failed: ${(err as Error).message}`, variant: 'error' }),
      },
    );
  };

  return (
    <div className="lg:ml-60 p-4 sm:p-6 xl:p-8 max-w-4xl space-y-6">
      <TopBar title="Settings" subtitle="Configure AI providers, Gmail verification/sync, and targeting guardrails" />

      {/* LLM & API Keys */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles size={16} className="text-teal-500" /> AI & Prospecting Providers
          </CardTitle>
        </CardHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={cn('block text-xs font-medium mb-1', tc.t3)}>Preferred Provider</label>
            <select
              value={llmForm.provider}
              onChange={(e) => setLlmForm((p) => ({ ...p, provider: e.target.value as LlmProviderChoice }))}
              className={cn(
                'w-full rounded-xl px-3 py-2 text-xs border outline-none',
                tc.d ? 'bg-white/5 border-white/10 text-slate-100' : 'bg-white border-slate-200 text-slate-800',
              )}
            >
              <option value="auto">Auto (Ollama → API → Claude CLI)</option>
              <option value="ollama">Local Ollama</option>
              <option value="anthropic">Anthropic Claude</option>
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
              <option value="claude-cli">Claude CLI</option>
            </select>
          </div>
          <Input
            label="Ollama URL"
            value={llmForm.ollamaUrl}
            onChange={(e) => setLlmForm((p) => ({ ...p, ollamaUrl: e.target.value }))}
          />
          <Input
            label="Ollama Model"
            value={llmForm.ollamaModel}
            onChange={(e) => setLlmForm((p) => ({ ...p, ollamaModel: e.target.value }))}
          />
          <Input
            label="Anthropic API Key"
            type="password"
            value={llmForm.anthropicApiKey}
            onChange={(e) => setLlmForm((p) => ({ ...p, anthropicApiKey: e.target.value }))}
            placeholder="sk-ant-..."
          />
          <Input
            label="Gemini API Key"
            type="password"
            value={llmForm.geminiApiKey}
            onChange={(e) => setLlmForm((p) => ({ ...p, geminiApiKey: e.target.value }))}
            placeholder="AIza..."
          />
          <Input
            label="OpenAI API Key"
            type="password"
            value={llmForm.openaiApiKey}
            onChange={(e) => setLlmForm((p) => ({ ...p, openaiApiKey: e.target.value }))}
            placeholder="sk-..."
          />
          <Input
            label="Explorium API Key (Outreach)"
            type="password"
            value={llmForm.exploriumApiKey}
            onChange={(e) => setLlmForm((p) => ({ ...p, exploriumApiKey: e.target.value }))}
          />
        </div>
      </Card>

      {/* Gmail */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail size={16} className="text-teal-500" /> Gmail (OTP Verification, Sync & Outreach)
          </CardTitle>
        </CardHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Gmail Address"
            type="email"
            value={gmailForm.user}
            onChange={(e) => setGmailForm((p) => ({ ...p, user: e.target.value }))}
            placeholder="you@gmail.com"
          />
          <Input
            label="Gmail 16-Char App Password"
            type="password"
            value={gmailForm.appPassword}
            onChange={(e) => setGmailForm((p) => ({ ...p, appPassword: e.target.value }))}
            placeholder="xxxx xxxx xxxx xxxx"
          />
        </div>
        <div className="flex justify-end mt-4">
          <Button size="sm" loading={updateSettings.isPending} onClick={handleSaveIntegrations}>
            <KeyRound size={13} /> Save Integration Settings
          </Button>
        </div>
      </Card>

      {/* Guardrails */}
      {profile && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert size={16} className="text-teal-500" /> Targeting & Blocklist Guardrails
            </CardTitle>
          </CardHeader>
          <div className="space-y-4">
            <div>
              <p className={cn('text-xs font-medium mb-2', tc.t3)}>Allowed Seniority Levels</p>
              <div className="flex flex-wrap gap-1.5">
                {SENIORITY_OPTIONS.map((opt) => {
                  const active = targetSeniority.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setTargetSeniority((prev) =>
                          prev.includes(opt.id) ? prev.filter((x) => x !== opt.id) : [...prev, opt.id],
                        )
                      }
                      className={cn(
                        'px-3 py-1 rounded-full text-xs font-semibold border cursor-pointer transition-all',
                        active
                          ? 'clay-btn-primary text-white border-transparent'
                          : tc.d
                            ? 'bg-white/5 border-white/10 text-slate-300'
                            : 'bg-slate-100 border-slate-200 text-slate-600',
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <Input
              label="Excluded Companies (comma-separated — skipped by Autopilot)"
              value={excludedCompaniesText}
              onChange={(e) => setExcludedCompaniesText(e.target.value)}
              placeholder="e.g. Stripe, Google, Meta"
            />
            <div className="flex justify-end">
              <Button size="sm" loading={updateProfile.isPending} onClick={handleSaveFilters}>
                <Save size={13} /> Save Guardrails
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
