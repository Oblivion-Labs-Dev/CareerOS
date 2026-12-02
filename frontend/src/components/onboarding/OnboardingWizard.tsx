import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  FileText,
  KeyRound,
  Sparkles,
  Upload,
  UserCheck,
  Zap,
} from 'lucide-react';
import {
  useCreateEducation,
  useCreateProfile,
  useCreateProject,
  useCreateSkill,
  useCreateWorkExperience,
  useParseResume,
  useUpdateAppSettings,
  useUploadResume,
} from '../../api/hooks';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { MultiSelect } from '../ui/MultiSelect';
import { JOB_TITLE_OPTIONS, LOCATION_OPTIONS } from '../../lib/presets';
import { useTheme } from '../../lib/theme';
import { useToast } from '../../lib/toast';
import { cn } from '../../lib/utils';
import {
  CompanySize,
  type LlmProviderChoice,
  type ParsedResumeDraft,
  type SeniorityLevel,
  WorkExperienceType,
} from '../../types';

const SENIORITY_OPTIONS: { id: SeniorityLevel; label: string }[] = [
  { id: 'intern', label: 'Intern' },
  { id: 'entry', label: 'Entry / New Grad' },
  { id: 'mid', label: 'Mid-Level' },
  { id: 'senior', label: 'Senior' },
  { id: 'staff', label: 'Staff / Principal' },
  { id: 'lead', label: 'Lead' },
];

export function OnboardingWizard() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const toast = useToast();

  const parseResume = useParseResume();
  const createProfile = useCreateProfile();
  const updateSettings = useUpdateAppSettings();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [parsedDraft, setParsedDraft] = useState<ParsedResumeDraft | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    emailAddress: '',
    phoneNumber: '',
    locationCity: '',
    locationStateOrRegion: '',
    locationCountryCode: 'US',
    linkedInProfileUrl: '',
    githubProfileUrl: '',
    personalWebsiteUrl: '',
    professionalSummary: '',
    targetJobTitles: [] as string[],
    targetLocations: ['Remote'] as string[],
    minimumAnnualSalaryUsd: '',
    isOpenToRemote: true,
    yearsOfExperience: '',
    targetSeniorityLevels: ['entry', 'mid'] as SeniorityLevel[],
    authorizedToWorkInUS: 'unset' as 'yes' | 'no' | 'unset',
    requiresVisaSponsorship: 'unset' as 'yes' | 'no' | 'unset',
    gender: '',
    raceEthnicity: '',
  });

  const [integrations, setIntegrations] = useState({
    llmProvider: 'auto' as LlmProviderChoice,
    anthropicApiKey: '',
    geminiApiKey: '',
    openaiApiKey: '',
    gmailUser: '',
    gmailAppPassword: '',
  });

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setResumeFile(file);
    try {
      const draft = await parseResume.mutateAsync(file);
      setParsedDraft(draft);
      setForm((prev) => ({
        ...prev,
        firstName: draft.firstName || prev.firstName,
        lastName: draft.lastName || prev.lastName,
        emailAddress: draft.emailAddress || prev.emailAddress,
        phoneNumber: draft.phoneNumber || prev.phoneNumber,
        locationCity: draft.locationCity || prev.locationCity,
        locationStateOrRegion: draft.locationStateOrRegion || prev.locationStateOrRegion,
        locationCountryCode: draft.locationCountryCode || prev.locationCountryCode,
        linkedInProfileUrl: draft.linkedInProfileUrl || prev.linkedInProfileUrl,
        githubProfileUrl: draft.githubProfileUrl || prev.githubProfileUrl,
        personalWebsiteUrl: draft.personalWebsiteUrl || prev.personalWebsiteUrl,
        professionalSummary: draft.professionalSummary || prev.professionalSummary,
        targetJobTitles:
          draft.targetJobTitles.length > 0 ? draft.targetJobTitles : prev.targetJobTitles,
      }));
      toast({
        message: `Parsed resume: ${draft.workExperiences.length} roles · ${draft.skills.length} skills · ${draft.educationEntries.length} degrees`,
        variant: 'success',
      });
    } catch (err) {
      toast({ message: `Could not parse resume: ${(err as Error).message}`, variant: 'error' });
    }
  };

  const toggleSeniority = (lvl: SeniorityLevel) => {
    setForm((prev) => ({
      ...prev,
      targetSeniorityLevels: prev.targetSeniorityLevels.includes(lvl)
        ? prev.targetSeniorityLevels.filter((x) => x !== lvl)
        : [...prev.targetSeniorityLevels, lvl],
    }));
  };

  // Hooks initialized dynamically during submit via fetch/api or pre-bound helper
  const uploadResume = useUploadResume('');
  const createWork = useCreateWorkExperience('');
  const createEdu = useCreateEducation('');
  const createSkill = useCreateSkill('');
  const createProject = useCreateProject('');
  void uploadResume;
  void createWork;
  void createEdu;
  void createSkill;
  void createProject;

  const handleLaunch = async () => {
    if (!form.firstName.trim() || !form.lastName.trim() || !form.emailAddress.trim()) {
      toast({ message: 'Please enter your first name, last name, and email address.', variant: 'error' });
      setStep(2);
      return;
    }

    setSubmitting(true);
    try {
      const profile = await createProfile.mutateAsync({
        firstName: form.firstName.trim(),
        middleName: null,
        lastName: form.lastName.trim(),
        emailAddress: form.emailAddress.trim(),
        phoneNumber: form.phoneNumber.trim() || null,
        locationCity: form.locationCity.trim() || null,
        locationStateOrRegion: form.locationStateOrRegion.trim() || null,
        locationCountryCode: form.locationCountryCode.trim() || 'US',
        linkedInProfileUrl: form.linkedInProfileUrl.trim() || null,
        githubProfileUrl: form.githubProfileUrl.trim() || null,
        personalWebsiteUrl: form.personalWebsiteUrl.trim() || null,
        professionalSummary: form.professionalSummary.trim() || null,
        yearsOfExperience: form.yearsOfExperience ? Number(form.yearsOfExperience) : null,
        targetJobTitles: form.targetJobTitles,
        targetSeniorityLevels: form.targetSeniorityLevels,
        targetLocations: form.targetLocations,
        minimumAnnualSalaryUsd: Number(form.minimumAnnualSalaryUsd) || 0,
        isOpenToRemote: form.isOpenToRemote,
        preferredCompanySizes: [CompanySize.Startup, CompanySize.Midsize, CompanySize.Enterprise],
        targetWorkExperienceTypes: [WorkExperienceType.FullTime],
        excludedIndustries: [],
        excludedCompanies: [],
        maximumCommuteDistanceKm: 50,
        workAuthorization: {
          authorizedToWorkInUS:
            form.authorizedToWorkInUS === 'yes' ? true : form.authorizedToWorkInUS === 'no' ? false : null,
          requiresVisaSponsorship:
            form.requiresVisaSponsorship === 'yes' ? true : form.requiresVisaSponsorship === 'no' ? false : null,
        },
        demographics: {
          gender: form.gender.trim() || null,
          raceEthnicity: form.raceEthnicity.trim() || null,
        },
        onboardingCompleted: true,
      });

      const pid = profile.candidateProfileId;

      if (resumeFile) {
        const fd = new FormData();
        fd.append('file', resumeFile);
        fd.append('label', resumeFile.name.replace(/\.[^.]+$/, ''));
        fd.append('isDefault', 'true');
        await fetch(`/api/persona/profiles/${pid}/resume-files/upload`, {
          method: 'POST',
          body: fd,
        });
      }

      if (parsedDraft) {
        for (const w of parsedDraft.workExperiences) {
          await fetch(`/api/persona/profiles/${pid}/work-experience`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(w),
          });
        }
        for (const e of parsedDraft.educationEntries) {
          await fetch(`/api/persona/profiles/${pid}/education`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(e),
          });
        }
        for (const s of parsedDraft.skills) {
          await fetch(`/api/persona/profiles/${pid}/skills`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(s),
          });
        }
        for (const p of parsedDraft.projects) {
          await fetch(`/api/persona/profiles/${pid}/projects`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(p),
          });
        }
      }

      if (
        integrations.anthropicApiKey.trim() ||
        integrations.geminiApiKey.trim() ||
        integrations.openaiApiKey.trim() ||
        integrations.gmailUser.trim() ||
        integrations.llmProvider !== 'auto'
      ) {
        await updateSettings.mutateAsync({
          llm: {
            provider: integrations.llmProvider,
            ...(integrations.anthropicApiKey.trim() && { anthropicApiKey: integrations.anthropicApiKey.trim() }),
            ...(integrations.geminiApiKey.trim() && { geminiApiKey: integrations.geminiApiKey.trim() }),
            ...(integrations.openaiApiKey.trim() && { openaiApiKey: integrations.openaiApiKey.trim() }),
          },
          ...(integrations.gmailUser.trim() && {
            gmail: {
              user: integrations.gmailUser.trim(),
              appPassword: integrations.gmailAppPassword.trim(),
            },
          }),
        });
      }

      toast({ message: `Welcome to Zapply, ${profile.firstName}!`, variant: 'success' });
    } catch (err) {
      toast({ message: `Setup failed: ${(err as Error).message}`, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-8 relative z-20">
      <div className={cn('w-full max-w-2xl p-6 sm:p-8', isDark ? 'clay-panel-dark' : 'clay-panel')}>
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl clay-btn-primary flex items-center justify-center text-white shadow-md">
              <Zap size={20} />
            </div>
            <div>
              <h1 className={cn('text-xl font-extrabold font-display', isDark ? 'text-white' : 'text-slate-900')}>
                Welcome to Zapply
              </h1>
              <p className={cn('text-xs', isDark ? 'text-slate-400' : 'text-slate-500')}>
                Your calm, truthfulness-first job application autopilot
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-semibold">
            {[1, 2, 3].map((n) => (
              <span
                key={n}
                className={cn(
                  'w-7 h-7 rounded-full flex items-center justify-center font-mono-num transition-all',
                  step === n
                    ? 'clay-btn-primary text-white'
                    : step > n
                      ? isDark
                        ? 'bg-teal-500/20 text-teal-300'
                        : 'bg-teal-100 text-teal-700'
                      : isDark
                        ? 'bg-white/5 text-slate-500'
                        : 'bg-slate-100 text-slate-400',
                )}
              >
                {step > n ? <CheckCircle2 size={14} /> : n}
              </span>
            ))}
          </div>
        </div>

        {/* Agent + Local Model Recommendation */}
        <div
          className={cn(
            'mb-6 rounded-2xl border px-4 py-3 flex items-start gap-3 text-xs',
            isDark
              ? 'bg-teal-500/10 border-teal-500/25 text-teal-100'
              : 'bg-teal-50/80 border-teal-200 text-teal-950',
          )}
        >
          <Bot size={16} className="text-teal-500 flex-shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <p className="font-semibold">
              Recommended: Run Zapply inside an AI coding agent (Claude Code, Antigravity / AGY, Codex, or Cursor) or with local Ollama for better performance.
            </p>
            <p className={cn('mt-0.5', isDark ? 'text-teal-200/80' : 'text-teal-800')}>
              Zapply automatically uses detected local models/CLIs (<code className="font-mono">ollama</code>, <code className="font-mono">claude</code>) to answer screening questions and ships <code className="font-mono">AGENTS.md</code>, <code className="font-mono">CLAUDE.md</code>, <code className="font-mono">.cursorrules</code>, and <code className="font-mono">.agent/workflows/</code> so your agent can resolve questions or fix ATS form issues directly.
            </p>
          </div>
        </div>

        {/* Step 1: Drop Resume */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className={cn('text-base font-bold mb-1', isDark ? 'text-white' : 'text-slate-900')}>
                Step 1 · Drop your Resume
              </h2>
              <p className={cn('text-xs', isDark ? 'text-slate-400' : 'text-slate-500')}>
                Upload your PDF or DOCX resume to auto-fill your profile, work history, education, and skills.
              </p>
            </div>

            <label
              className={cn(
                'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center cursor-pointer transition-all',
                isDark
                  ? 'border-teal-500/30 bg-white/[0.02] hover:bg-white/[0.04]'
                  : 'border-teal-300 bg-teal-50/40 hover:bg-teal-50/80',
              )}
            >
              <input
                type="file"
                accept=".pdf,.docx,.txt"
                className="hidden"
                onChange={(e) => void handleFileSelected(e.target.files?.[0] ?? null)}
              />
              <div className="w-12 h-12 rounded-2xl bg-teal-500/15 text-teal-500 flex items-center justify-center mb-3">
                {parseResume.isPending ? <Sparkles size={22} className="animate-pulse" /> : <Upload size={22} />}
              </div>
              <p className={cn('text-sm font-semibold', isDark ? 'text-white' : 'text-slate-900')}>
                {resumeFile ? resumeFile.name : 'Click to choose a PDF or DOCX resume'}
              </p>
              <p className={cn('text-xs mt-1', isDark ? 'text-slate-400' : 'text-slate-500')}>
                {parseResume.isPending
                  ? 'Extracting experience, education, and skills…'
                  : 'Stored locally on your machine — never shared with anyone else'}
              </p>
            </label>

            {parsedDraft && (
              <div
                className={cn(
                  'rounded-2xl p-4 border text-xs space-y-1.5',
                  isDark ? 'bg-teal-500/10 border-teal-500/20 text-teal-200' : 'bg-teal-50 border-teal-200 text-teal-900',
                )}
              >
                <div className="flex items-center gap-2 font-semibold">
                  <FileText size={14} />
                  <span>
                    Extracted for {parsedDraft.firstName || 'Candidate'} {parsedDraft.lastName}
                  </span>
                </div>
                <p className="opacity-85">
                  {parsedDraft.workExperiences.length} work roles · {parsedDraft.educationEntries.length} degrees ·{' '}
                  {parsedDraft.skills.length} skills · {parsedDraft.projects.length} projects
                </p>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className={cn('text-xs font-medium underline cursor-pointer', isDark ? 'text-slate-400' : 'text-slate-500')}
              >
                Skip and enter manually
              </button>
              <Button onClick={() => setStep(2)}>
                Continue <ArrowRight size={14} />
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Confirm Basics, Preferences & Work Auth */}
        {step === 2 && (
          <div className="space-y-4">
            <div>
              <h2 className={cn('text-base font-bold mb-1 flex items-center gap-2', isDark ? 'text-white' : 'text-slate-900')}>
                <UserCheck size={16} className="text-teal-500" />
                Step 2 · Confirm Profile & Preferences
              </h2>
              <p className={cn('text-xs', isDark ? 'text-slate-400' : 'text-slate-500')}>
                Zapply never guesses salary, work authorization, or demographics — leave blank to have Zapply ask you when needed.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="First Name *" value={form.firstName} onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))} placeholder="Alex" />
              <Input label="Last Name *" value={form.lastName} onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))} placeholder="Rivera" />
              <Input label="Email *" type="email" value={form.emailAddress} onChange={(e) => setForm((p) => ({ ...p, emailAddress: e.target.value }))} placeholder="alex@example.com" />
              <Input label="Phone" value={form.phoneNumber} onChange={(e) => setForm((p) => ({ ...p, phoneNumber: e.target.value }))} placeholder="555-014-8820" />
              <Input label="City" value={form.locationCity} onChange={(e) => setForm((p) => ({ ...p, locationCity: e.target.value }))} placeholder="Austin" />
              <Input label="State / Region" value={form.locationStateOrRegion} onChange={(e) => setForm((p) => ({ ...p, locationStateOrRegion: e.target.value }))} placeholder="TX" />
              <Input label="LinkedIn URL" value={form.linkedInProfileUrl} onChange={(e) => setForm((p) => ({ ...p, linkedInProfileUrl: e.target.value }))} placeholder="https://linkedin.com/in/..." />
              <Input label="GitHub URL" value={form.githubProfileUrl} onChange={(e) => setForm((p) => ({ ...p, githubProfileUrl: e.target.value }))} placeholder="https://github.com/..." />
              <Input label="Years of Experience" type="number" value={form.yearsOfExperience} onChange={(e) => setForm((p) => ({ ...p, yearsOfExperience: e.target.value }))} placeholder="2" />
              <Input label="Min Annual Salary (USD)" type="number" value={form.minimumAnnualSalaryUsd} onChange={(e) => setForm((p) => ({ ...p, minimumAnnualSalaryUsd: e.target.value }))} placeholder="Leave blank to ask per role" />
            </div>

            <MultiSelect
              label="Target Job Titles"
              options={JOB_TITLE_OPTIONS}
              value={form.targetJobTitles}
              onChange={(next) => setForm((p) => ({ ...p, targetJobTitles: next }))}
              placeholder="Select target roles or type your own…"
            />
            <MultiSelect
              label="Target Locations"
              options={LOCATION_OPTIONS}
              value={form.targetLocations}
              onChange={(next) => setForm((p) => ({ ...p, targetLocations: next }))}
              placeholder="Select cities/remote or type your own…"
            />

            <div>
              <p className={cn('text-xs font-medium mb-1.5', isDark ? 'text-slate-300' : 'text-slate-700')}>
                Target Seniority Levels
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SENIORITY_OPTIONS.map((opt) => {
                  const active = form.targetSeniorityLevels.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleSeniority(opt.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer',
                        active
                          ? 'clay-btn-primary text-white border-transparent'
                          : isDark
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className={cn('block text-xs font-medium mb-1', isDark ? 'text-slate-300' : 'text-slate-700')}>
                  Authorized to work in the US?
                </label>
                <select
                  value={form.authorizedToWorkInUS}
                  onChange={(e) => setForm((p) => ({ ...p, authorizedToWorkInUS: e.target.value as 'yes' | 'no' | 'unset' }))}
                  className={cn(
                    'w-full rounded-xl px-3 py-2 text-xs border outline-none',
                    isDark ? 'bg-white/5 border-white/10 text-slate-100' : 'bg-white border-slate-200 text-slate-800',
                  )}
                >
                  <option value="unset">Ask me later</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </div>
              <div>
                <label className={cn('block text-xs font-medium mb-1', isDark ? 'text-slate-300' : 'text-slate-700')}>
                  Requires visa sponsorship?
                </label>
                <select
                  value={form.requiresVisaSponsorship}
                  onChange={(e) => setForm((p) => ({ ...p, requiresVisaSponsorship: e.target.value as 'yes' | 'no' | 'unset' }))}
                  className={cn(
                    'w-full rounded-xl px-3 py-2 text-xs border outline-none',
                    isDark ? 'bg-white/5 border-white/10 text-slate-100' : 'bg-white border-slate-200 text-slate-800',
                  )}
                >
                  <option value="unset">Ask me later</option>
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button variant="secondary" size="sm" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button onClick={() => setStep(3)}>
                Continue <ArrowRight size={14} />
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Optional Integrations & Launch */}
        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h2 className={cn('text-base font-bold mb-1 flex items-center gap-2', isDark ? 'text-white' : 'text-slate-900')}>
                <KeyRound size={16} className="text-teal-500" />
                Step 3 · Optional AI & Gmail Setup
              </h2>
              <p className={cn('text-xs', isDark ? 'text-slate-400' : 'text-slate-500')}>
                Skip this anytime and configure later in Settings. Zapply works locally with zero API keys too.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={cn('block text-xs font-medium mb-1', isDark ? 'text-slate-300' : 'text-slate-700')}>
                  Preferred LLM Provider
                </label>
                <select
                  value={integrations.llmProvider}
                  onChange={(e) => setIntegrations((p) => ({ ...p, llmProvider: e.target.value as LlmProviderChoice }))}
                  className={cn(
                    'w-full rounded-xl px-3 py-2 text-xs border outline-none',
                    isDark ? 'bg-white/5 border-white/10 text-slate-100' : 'bg-white border-slate-200 text-slate-800',
                  )}
                >
                  <option value="auto">Auto (Ollama → API → Claude CLI)</option>
                  <option value="ollama">Local Ollama</option>
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="openai">OpenAI</option>
                </select>
              </div>
              <Input
                label="Anthropic API Key (optional)"
                type="password"
                value={integrations.anthropicApiKey}
                onChange={(e) => setIntegrations((p) => ({ ...p, anthropicApiKey: e.target.value }))}
                placeholder="sk-ant-..."
              />
              <Input
                label="Gemini API Key (optional)"
                type="password"
                value={integrations.geminiApiKey}
                onChange={(e) => setIntegrations((p) => ({ ...p, geminiApiKey: e.target.value }))}
                placeholder="AIza..."
              />
              <Input
                label="OpenAI API Key (optional)"
                type="password"
                value={integrations.openaiApiKey}
                onChange={(e) => setIntegrations((p) => ({ ...p, openaiApiKey: e.target.value }))}
                placeholder="sk-..."
              />
              <Input
                label="Gmail Address (OTP & Sync, optional)"
                type="email"
                value={integrations.gmailUser}
                onChange={(e) => setIntegrations((p) => ({ ...p, gmailUser: e.target.value }))}
                placeholder="you@gmail.com"
              />
              <Input
                label="Gmail App Password (optional)"
                type="password"
                value={integrations.gmailAppPassword}
                onChange={(e) => setIntegrations((p) => ({ ...p, gmailAppPassword: e.target.value }))}
                placeholder="16-char app password"
              />
            </div>

            <div className="flex items-center justify-between pt-3">
              <Button variant="secondary" size="sm" onClick={() => setStep(2)}>
                Back
              </Button>
              <Button loading={submitting} onClick={() => void handleLaunch()}>
                <Zap size={14} /> Launch Zapply
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
