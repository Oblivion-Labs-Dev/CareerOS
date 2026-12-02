import { useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  Globe,
  Plus,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  Wand2,
} from 'lucide-react';
import {
  useAccomplishments,
  useCoverLetters,
  useCreateAccomplishment,
  useCreateMarket,
  useCreatePrepItem,
  useCreateReferral,
  useCreateTargetCompany,
  useDeleteAccomplishment,
  useDeleteCoverLetter,
  useDeleteMarket,
  useDeletePrepItem,
  useDeleteReferral,
  useDeleteTargetCompany,
  useGenerateCoverLetter,
  useInterviewPrep,
  useMarkets,
  useProfiles,
  useReferrals,
  useReleaseLease,
  useSystemDiagnostics,
  useTailorResume,
  useTargetCompanies,
  useUpdatePrepItem,
  useUpdateReferral,
} from '../api/hooks';
import { EmptyState, LoadingSpinner, TopBar } from '../components/layout/Sidebar';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { MultiSelect } from '../components/ui/MultiSelect';
import { LOCATION_OPTIONS, TECH_SKILL_OPTIONS } from '../lib/presets';
import { useTC } from '../lib/tc';
import { useToast } from '../lib/toast';
import { cn, formatRelative } from '../lib/utils';
import type {
  MarketRegionType,
  PrepStatus,
  ReferralStatus,
  TargetCompanyTier,
} from '../types';

type MiscTab =
  | 'stories'
  | 'tailor'
  | 'cover-letters'
  | 'referrals'
  | 'markets'
  | 'prep'
  | 'diagnostics';

const MISC_TABS: { id: MiscTab; label: string; icon: React.ElementType }[] = [
  { id: 'stories', label: 'Story Corpus', icon: BookOpen },
  { id: 'tailor', label: 'Resume Tailor', icon: Wand2 },
  { id: 'cover-letters', label: 'Cover Letters', icon: FileText },
  { id: 'referrals', label: 'Referrals', icon: Users },
  { id: 'markets', label: 'Companies & Markets', icon: Building2 },
  { id: 'prep', label: 'Interview Prep', icon: ClipboardCheck },
  { id: 'diagnostics', label: 'Diagnostics', icon: Activity },
];

export function Miscellaneous() {
  const tc = useTC();
  const { data: profiles = [] } = useProfiles();
  const profileId = profiles[0]?.candidateProfileId ?? '';
  const [tab, setTab] = useState<MiscTab>('stories');

  return (
    <div className="lg:ml-60 p-4 sm:p-6 xl:p-8 max-w-6xl">
      <TopBar
        title="Miscellaneous"
        subtitle="Retained CareerOS & Lunova tools — keep what you use"
      />

      <div className={cn('flex gap-1 mb-6 rounded-xl p-1 overflow-x-auto', tc.tabBar)}>
        {MISC_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cn(
              'flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm transition-all cursor-pointer whitespace-nowrap flex-shrink-0',
              tab === id ? tc.tabActive : tc.tabInactive,
            )}
          >
            <Icon size={14} className="flex-shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {tab === 'stories' && <StoryCorpusPanel profileId={profileId} />}
      {tab === 'tailor' && <ResumeTailorPanel profileId={profileId} />}
      {tab === 'cover-letters' && <CoverLettersPanel profileId={profileId} />}
      {tab === 'referrals' && <ReferralsPanel profileId={profileId} />}
      {tab === 'markets' && <CompaniesMarketsPanel profileId={profileId} />}
      {tab === 'prep' && <InterviewPrepPanel profileId={profileId} />}
      {tab === 'diagnostics' && <DiagnosticsPanel />}
    </div>
  );
}

// ── 1. Story Corpus / Accomplishments ─────────────────────────────────────────

function StoryCorpusPanel({ profileId }: { profileId: string }) {
  const tc = useTC();
  const toast = useToast();
  const { data: stories = [], isLoading } = useAccomplishments(profileId || undefined);
  const createStory = useCreateAccomplishment();
  const deleteStory = useDeleteAccomplishment();

  const [form, setForm] = useState({
    title: '',
    category: 'Distributed Systems',
    companyName: '',
    situation: '',
    action: '',
    result: '',
    metrics: [] as string[],
    skills: [] as string[],
  });

  const handleAdd = () => {
    if (!form.title.trim()) return;
    createStory.mutate(
      {
        candidateProfileId: profileId,
        title: form.title.trim(),
        category: form.category.trim() || 'Engineering',
        companyName: form.companyName.trim() || null,
        situation: form.situation.trim(),
        action: form.action.trim(),
        result: form.result.trim(),
        metrics: form.metrics,
        skills: form.skills,
      },
      {
        onSuccess: () => {
          setForm({ title: '', category: 'Distributed Systems', companyName: '', situation: '', action: '', result: '', metrics: [], skills: [] });
          toast({ message: 'Saved story to corpus', variant: 'success' });
        },
      },
    );
  };

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Add STAR Story / Accomplishment</CardTitle>
        </CardHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Story Title *" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} placeholder="Reduced p99 ingestion latency by 42%" />
          <Input label="Category" value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))} placeholder="Backend / Reliability / Leadership" />
          <Input label="Company / Project" value={form.companyName} onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))} placeholder="Optional" />
          <MultiSelect
            label="Quantified Metrics"
            value={form.metrics}
            onChange={(next) => setForm((p) => ({ ...p, metrics: next }))}
            placeholder="Type a metric (e.g. 42% p99 latency drop) and press Enter…"
          />
          <Input label="Situation" value={form.situation} onChange={(e) => setForm((p) => ({ ...p, situation: e.target.value }))} placeholder="Context or bottleneck..." />
          <Input label="Action" value={form.action} onChange={(e) => setForm((p) => ({ ...p, action: e.target.value }))} placeholder="What you designed and built..." />
          <Input label="Result" value={form.result} onChange={(e) => setForm((p) => ({ ...p, result: e.target.value }))} placeholder="Measurable outcome..." />
          <MultiSelect
            label="Skills Used"
            options={TECH_SKILL_OPTIONS}
            value={form.skills}
            onChange={(next) => setForm((p) => ({ ...p, skills: next }))}
            placeholder="Select skills or add custom…"
          />
          <div className="sm:col-span-2 flex justify-end">
            <Button size="sm" disabled={!form.title.trim()} loading={createStory.isPending} onClick={handleAdd}>
              <Plus size={13} /> Add Story
            </Button>
          </div>
        </div>
      </Card>

      {stories.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No stories in corpus yet"
          body="Capture your STAR accomplishments and metrics here. Zapply ranks them against job descriptions inside Resume Tailor & Cover Letters."
        />
      ) : (
        <div className="space-y-3">
          {stories.map((s) => (
            <Card key={s.accomplishmentId}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={cn('text-sm font-semibold', tc.t1)}>{s.title}</p>
                    <Badge variant="cyan">{s.category}</Badge>
                    {s.companyName && <Badge variant="default">{s.companyName}</Badge>}
                  </div>
                  {(s.situation || s.action || s.result) && (
                    <p className={cn('text-xs leading-relaxed', tc.t3)}>
                      {[s.situation, s.action, s.result].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {s.metrics.map((m) => (
                      <Badge key={m} variant="success">{m}</Badge>
                    ))}
                    {s.skills.map((sk) => (
                      <Badge key={sk} variant="default">{sk}</Badge>
                    ))}
                  </div>
                </div>
                <button
                  onClick={() => deleteStory.mutate(s.accomplishmentId)}
                  className={cn('p-2 rounded-lg cursor-pointer', tc.t4, 'hover:text-rose-400')}
                  title="Delete story"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 2. Evidence-Grounded Resume Tailor ────────────────────────────────────────

function ResumeTailorPanel({ profileId }: { profileId: string }) {
  const tc = useTC();
  const tailor = useTailorResume();
  const [jobTitle, setJobTitle] = useState('');
  const [descriptionText, setDescriptionText] = useState('');

  const handleAnalyze = () => {
    if (!jobTitle.trim() || !descriptionText.trim()) return;
    tailor.mutate({ candidateProfileId: profileId || undefined, jobTitle, descriptionText });
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Evidence-Grounded Resume Tailor & ATS Scanner</CardTitle>
        </CardHeader>
        <div className="space-y-3">
          <Input
            label="Target Job Title"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            placeholder="Senior Backend Engineer"
          />
          <div>
            <label className={cn('text-xs font-medium uppercase tracking-wide mb-1.5 block', tc.t4)}>
              Job Description
            </label>
            <textarea
              rows={5}
              value={descriptionText}
              onChange={(e) => setDescriptionText(e.target.value)}
              placeholder="Paste the job description to match against your uploaded resume and Story Corpus..."
              className={cn(
                'w-full px-3.5 py-2.5 rounded-xl text-xs outline-none border resize-y',
                tc.d
                  ? 'bg-white/5 border-white/10 text-slate-200 focus:border-teal-500/60'
                  : 'bg-white border-slate-200 text-slate-800 focus:border-teal-500',
              )}
            />
          </div>
          <div className="flex justify-end">
            <Button
              size="sm"
              disabled={!jobTitle.trim() || !descriptionText.trim()}
              loading={tailor.isPending}
              onClick={handleAnalyze}
            >
              <Sparkles size={13} /> Analyze & Recommend Stories
            </Button>
          </div>
        </div>
      </Card>

      {tailor.data && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <CardTitle>ATS Score: {tailor.data.atsScore}%</CardTitle>
              <p className={cn('text-xs mt-0.5', tc.t4)}>
                Source: {tailor.data.resumeUsedLabel ?? 'Profile skills & work history'} · {tailor.data.matchedTerms.length}/{tailor.data.totalRequiredTerms} terms matched
              </p>
            </div>
            <Badge variant={tailor.data.atsScore >= 70 ? 'success' : 'warning'}>
              {tailor.data.atsScore}% Match
            </Badge>
          </div>

          <div className="flex flex-wrap gap-1.5 mb-4">
            {tailor.data.matchedTerms.map((t) => (
              <Badge key={t} variant="success">{t}</Badge>
            ))}
            {tailor.data.missingTerms.map((t) => (
              <Badge key={t} variant="warning">gap: {t}</Badge>
            ))}
          </div>

          <p className={cn('text-xs font-bold uppercase tracking-wider mb-2', tc.t4)}>
            Grounded Story Bullets From Your Corpus
          </p>
          {tailor.data.recommendedStories.length === 0 ? (
            <p className={cn('text-xs', tc.t4)}>Add stories in the Story Corpus tab to see ranked resume bullets here.</p>
          ) : (
            <div className="space-y-2">
              {tailor.data.recommendedStories.map((st) => (
                <div
                  key={st.accomplishmentId}
                  className={cn('p-3 rounded-xl border text-xs space-y-1', tc.d ? 'bg-white/[0.025] border-white/[0.07]' : 'bg-slate-50 border-slate-200')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn('font-semibold', tc.t1)}>{st.title}</span>
                    <Badge variant="cyan">{st.relevanceScore}% relevance</Badge>
                  </div>
                  <p className={tc.t3}>{st.bullet}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

// ── 3. Grounded Cover Letter Studio ───────────────────────────────────────────

function CoverLettersPanel({ profileId }: { profileId: string }) {
  const tc = useTC();
  const toast = useToast();
  const { data: letters = [], isLoading } = useCoverLetters(profileId || undefined);
  const generate = useGenerateCoverLetter();
  const deleteLetter = useDeleteCoverLetter();

  const [companyName, setCompanyName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [jobDescription, setJobDescription] = useState('');

  const handleGenerate = () => {
    if (!companyName.trim() || !jobTitle.trim()) return;
    generate.mutate(
      { candidateProfileId: profileId || undefined, companyName, jobTitle, jobDescription },
      {
        onSuccess: () => {
          setCompanyName('');
          setJobTitle('');
          setJobDescription('');
          toast({ message: 'Generated grounded cover letter', variant: 'success' });
        },
      },
    );
  };

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Cover Letter Generator (Grounded in Profile & Story Corpus)</CardTitle>
        </CardHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Company Name *" value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Stripe" />
          <Input label="Job Title *" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="Backend Engineer" />
          <div className="sm:col-span-2">
            <Input label="Job Description Notes (optional)" value={jobDescription} onChange={(e) => setJobDescription(e.target.value)} placeholder="Focus areas or key stack terms..." />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <Button size="sm" disabled={!companyName.trim() || !jobTitle.trim()} loading={generate.isPending} onClick={handleGenerate}>
              <FileText size={13} /> Generate Cover Letter
            </Button>
          </div>
        </div>
      </Card>

      {letters.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No cover letters saved"
          body="Generate a clean cover letter grounded strictly in your verified profile, work history, and Story Corpus."
        />
      ) : (
        <div className="space-y-3">
          {letters.map((c) => (
            <Card key={c.coverLetterId}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <p className={cn('text-sm font-semibold', tc.t1)}>{c.companyName} — {c.jobTitle}</p>
                  <p className={cn('text-[11px]', tc.t4)}>{c.provider} · {formatRelative(c.createdAtUtc)}</p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard.writeText(c.content);
                      toast({ message: 'Copied cover letter', variant: 'success' });
                    }}
                  >
                    <Copy size={12} /> Copy
                  </Button>
                  <button
                    onClick={() => deleteLetter.mutate(c.coverLetterId)}
                    className={cn('p-2 rounded-lg cursor-pointer', tc.t4, 'hover:text-rose-400')}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <pre className={cn('whitespace-pre-wrap font-sans text-xs leading-relaxed p-3 rounded-xl border', tc.t2, tc.d ? 'bg-white/[0.02] border-white/[0.06]' : 'bg-slate-50 border-slate-200')}>
                {c.content}
              </pre>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 4. Referrals CRM ──────────────────────────────────────────────────────────

const REFERRAL_STATUSES: ReferralStatus[] = ['DRAFTED', 'REQUESTED', 'REFERRED', 'INTERVIEW', 'CLOSED'];

function ReferralsPanel({ profileId }: { profileId: string }) {
  const tc = useTC();
  const { data: referrals = [], isLoading } = useReferrals(profileId || undefined);
  const createRef = useCreateReferral();
  const updateRef = useUpdateReferral();
  const deleteRef = useDeleteReferral();

  const [form, setForm] = useState({
    contactName: '',
    contactEmail: '',
    contactRole: '',
    companyName: '',
    targetRole: '',
    notes: '',
  });

  const handleAdd = () => {
    if (!form.contactName.trim() || !form.companyName.trim()) return;
    createRef.mutate(
      { candidateProfileId: profileId, ...form },
      { onSuccess: () => setForm({ contactName: '', contactEmail: '', contactRole: '', companyName: '', targetRole: '', notes: '' }) },
    );
  };

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Track Referral Contact</CardTitle></CardHeader>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input label="Contact Name *" value={form.contactName} onChange={(e) => setForm((p) => ({ ...p, contactName: e.target.value }))} placeholder="Jordan Lee" />
          <Input label="Company *" value={form.companyName} onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))} placeholder="Databricks" />
          <Input label="Target Role" value={form.targetRole} onChange={(e) => setForm((p) => ({ ...p, targetRole: e.target.value }))} placeholder="Staff Backend Engineer" />
          <Input label="Contact Role" value={form.contactRole} onChange={(e) => setForm((p) => ({ ...p, contactRole: e.target.value }))} placeholder="Engineering Manager" />
          <Input label="Contact Email" value={form.contactEmail} onChange={(e) => setForm((p) => ({ ...p, contactEmail: e.target.value }))} placeholder="jordan@company.com" />
          <Input label="Notes" value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Alumni / intro context..." />
          <div className="sm:col-span-3 flex justify-end">
            <Button size="sm" disabled={!form.contactName.trim() || !form.companyName.trim()} loading={createRef.isPending} onClick={handleAdd}>
              <Plus size={13} /> Add Referral
            </Button>
          </div>
        </div>
      </Card>

      {referrals.length === 0 ? (
        <EmptyState icon={Users} title="No referrals tracked yet" body="Log employee referrals and intro requests here alongside your application pipeline." />
      ) : (
        <div className="space-y-2.5">
          {referrals.map((r) => (
            <Card key={r.referralId}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className={cn('text-sm font-semibold', tc.t1)}>{r.contactName} · <span className={tc.purple}>{r.companyName}</span></p>
                  <p className={cn('text-xs mt-0.5', tc.t4)}>
                    {[r.contactRole, r.targetRole, r.contactEmail].filter(Boolean).join(' · ') || 'Referral tracked'}
                  </p>
                  {r.notes && <p className={cn('text-xs mt-1', tc.t3)}>{r.notes}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={r.status}
                    onChange={(e) => updateRef.mutate({ id: r.referralId, status: e.target.value as ReferralStatus })}
                    className={cn(
                      'rounded-lg px-2.5 py-1.5 text-xs border outline-none cursor-pointer',
                      tc.d ? 'bg-white/5 border-white/10 text-slate-200' : 'bg-white border-slate-200 text-slate-700',
                    )}
                  >
                    {REFERRAL_STATUSES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                  <button
                    onClick={() => deleteRef.mutate(r.referralId)}
                    className={cn('p-2 rounded-lg cursor-pointer', tc.t4, 'hover:text-rose-400')}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 5. Target Companies & Markets Playbooks ───────────────────────────────────

function CompaniesMarketsPanel({ profileId }: { profileId: string }) {
  const tc = useTC();
  const { data: companies = [] } = useTargetCompanies(profileId || undefined);
  const { data: markets = [] } = useMarkets(profileId || undefined);
  const createCompany = useCreateTargetCompany();
  const deleteCompany = useDeleteTargetCompany();
  const createMarket = useCreateMarket();
  const deleteMarket = useDeleteMarket();

  const [companyForm, setCompanyForm] = useState({
    companyName: '',
    tier: 'TIER_1' as TargetCompanyTier,
    maxApplications: '3',
    careersUrl: '',
  });

  const [marketForm, setMarketForm] = useState({
    name: '',
    regionType: 'DOMESTIC' as MarketRegionType,
    locations: [] as string[],
    maxPostingAgeDays: '30',
    visaNotes: '',
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>Target Companies Watchlist</CardTitle></CardHeader>
          <div className="space-y-3">
            <Input label="Company Name *" value={companyForm.companyName} onChange={(e) => setCompanyForm((p) => ({ ...p, companyName: e.target.value }))} placeholder="Anthropic" />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={cn('text-xs font-medium uppercase tracking-wide mb-1.5 block', tc.t4)}>Priority Tier</label>
                <select
                  value={companyForm.tier}
                  onChange={(e) => setCompanyForm((p) => ({ ...p, tier: e.target.value as TargetCompanyTier }))}
                  className={cn('w-full rounded-xl px-3 py-2 text-xs border outline-none', tc.d ? 'bg-white/5 border-white/10 text-slate-200' : 'bg-white border-slate-200 text-slate-800')}
                >
                  <option value="TIER_1">TIER_1 (Dream / Review Guardrail)</option>
                  <option value="TIER_2">TIER_2 (High Priority)</option>
                  <option value="TIER_3">TIER_3 (Opportunistic)</option>
                </select>
              </div>
              <Input label="Max Apps Cap" type="number" value={companyForm.maxApplications} onChange={(e) => setCompanyForm((p) => ({ ...p, maxApplications: e.target.value }))} />
            </div>
            <Input label="Careers URL" value={companyForm.careersUrl} onChange={(e) => setCompanyForm((p) => ({ ...p, careersUrl: e.target.value }))} placeholder="https://..." />
            <div className="flex justify-end">
              <Button
                size="sm"
                disabled={!companyForm.companyName.trim()}
                onClick={() =>
                  createCompany.mutate(
                    {
                      candidateProfileId: profileId,
                      companyName: companyForm.companyName,
                      tier: companyForm.tier,
                      maxApplications: Number(companyForm.maxApplications) || 3,
                      careersUrl: companyForm.careersUrl || null,
                    },
                    { onSuccess: () => setCompanyForm({ companyName: '', tier: 'TIER_1', maxApplications: '3', careersUrl: '' }) },
                  )
                }
              >
                <Plus size={13} /> Add Target
              </Button>
            </div>
          </div>
        </Card>

        {companies.map((c) => (
          <Card key={c.targetCompanyId}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <p className={cn('text-sm font-semibold', tc.t1)}>{c.companyName}</p>
                  <Badge variant={c.tier === 'TIER_1' ? 'warning' : 'default'}>{c.tier}</Badge>
                </div>
                <p className={cn('text-xs mt-0.5', tc.t4)}>Max {c.maxApplications} apps {c.careersUrl ? `· ${c.careersUrl}` : ''}</p>
              </div>
              <button onClick={() => deleteCompany.mutate(c.targetCompanyId)} className={cn('p-2 rounded-lg cursor-pointer', tc.t4, 'hover:text-rose-400')}>
                <Trash2 size={14} />
              </button>
            </div>
          </Card>
        ))}
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Markets & Regional Playbooks</CardTitle>
          </CardHeader>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  createMarket.mutate({
                    candidateProfileId: profileId,
                    name: 'US Remote Hubs',
                    regionType: 'REMOTE',
                    locations: ['Remote - US', 'San Francisco', 'New York'],
                    maxPostingAgeDays: 30,
                  })
                }
              >
                <Globe size={12} /> + US Remote Playbook
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  createMarket.mutate({
                    candidateProfileId: profileId,
                    name: 'Japan Tech Market',
                    regionType: 'INTERNATIONAL',
                    locations: ['Tokyo', 'Remote - Japan'],
                    maxPostingAgeDays: 180,
                    visaNotes: '180-day posting window; check visa sponsorship support',
                  })
                }
              >
                <Globe size={12} /> + Japan 180d Playbook
              </Button>
            </div>

            <Input label="Playbook Name *" value={marketForm.name} onChange={(e) => setMarketForm((p) => ({ ...p, name: e.target.value }))} placeholder="Pacific Northwest / EU Remote" />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={cn('text-xs font-medium uppercase tracking-wide mb-1.5 block', tc.t4)}>Region Type</label>
                <select
                  value={marketForm.regionType}
                  onChange={(e) => setMarketForm((p) => ({ ...p, regionType: e.target.value as MarketRegionType }))}
                  className={cn('w-full rounded-xl px-3 py-2 text-xs border outline-none', tc.d ? 'bg-white/5 border-white/10 text-slate-200' : 'bg-white border-slate-200 text-slate-800')}
                >
                  <option value="DOMESTIC">DOMESTIC</option>
                  <option value="REMOTE">REMOTE</option>
                  <option value="INTERNATIONAL">INTERNATIONAL</option>
                </select>
              </div>
              <Input label="Max Posting Age (days)" type="number" value={marketForm.maxPostingAgeDays} onChange={(e) => setMarketForm((p) => ({ ...p, maxPostingAgeDays: e.target.value }))} />
            </div>
            <MultiSelect
              label="Target Locations"
              options={LOCATION_OPTIONS}
              value={marketForm.locations}
              onChange={(next) => setMarketForm((p) => ({ ...p, locations: next }))}
              placeholder="Select locations or type custom…"
            />
            <Input label="Visa / Regional Notes" value={marketForm.visaNotes} onChange={(e) => setMarketForm((p) => ({ ...p, visaNotes: e.target.value }))} placeholder="Work auth / relocation notes..." />
            <div className="flex justify-end">
              <Button
                size="sm"
                disabled={!marketForm.name.trim()}
                onClick={() =>
                  createMarket.mutate(
                    {
                      candidateProfileId: profileId,
                      name: marketForm.name,
                      regionType: marketForm.regionType,
                      locations: marketForm.locations,
                      maxPostingAgeDays: Number(marketForm.maxPostingAgeDays) || 30,
                      visaNotes: marketForm.visaNotes || null,
                    },
                    { onSuccess: () => setMarketForm({ name: '', regionType: 'DOMESTIC', locations: [], maxPostingAgeDays: '30', visaNotes: '' }) },
                  )
                }
              >
                <Plus size={13} /> Save Playbook
              </Button>
            </div>
          </div>
        </Card>

        {markets.map((m) => (
          <Card key={m.marketTargetId}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <p className={cn('text-sm font-semibold', tc.t1)}>{m.name}</p>
                  <Badge variant="cyan">{m.regionType}</Badge>
                  <Badge variant="default">{m.maxPostingAgeDays}d max age</Badge>
                </div>
                {m.locations.length > 0 && (
                  <p className={cn('text-xs mt-1', tc.t3)}>{m.locations.join(', ')}</p>
                )}
                {m.visaNotes && <p className={cn('text-xs mt-0.5', tc.t4)}>{m.visaNotes}</p>}
              </div>
              <button onClick={() => deleteMarket.mutate(m.marketTargetId)} className={cn('p-2 rounded-lg cursor-pointer', tc.t4, 'hover:text-rose-400')}>
                <Trash2 size={14} />
              </button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ── 6. Interview Prep Checklist ───────────────────────────────────────────────

const NEXT_STATUS: Record<PrepStatus, PrepStatus> = {
  TODO: 'IN_PROGRESS',
  IN_PROGRESS: 'READY',
  READY: 'TODO',
};

function InterviewPrepPanel({ profileId }: { profileId: string }) {
  const tc = useTC();
  const { data: items = [], isLoading } = useInterviewPrep(profileId || undefined);
  const createPrep = useCreatePrepItem();
  const updatePrep = useUpdatePrepItem();
  const deletePrep = useDeletePrepItem();

  const [form, setForm] = useState({ topic: '', category: 'System Design', companyName: '', notes: '' });

  const handleAdd = () => {
    if (!form.topic.trim()) return;
    createPrep.mutate(
      { candidateProfileId: profileId, ...form, companyName: form.companyName || null, notes: form.notes || null },
      { onSuccess: () => setForm({ topic: '', category: 'System Design', companyName: '', notes: '' }) },
    );
  };

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle>Interview Prep Checklist</CardTitle></CardHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="Prep Topic *" value={form.topic} onChange={(e) => setForm((p) => ({ ...p, topic: e.target.value }))} placeholder="Rate limiter & distributed locking" />
          <Input label="Category" value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))} placeholder="Behavioral / System Design / Coding" />
          <Input label="Company (optional)" value={form.companyName} onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))} placeholder="Stripe" />
          <Input label="Study Notes" value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Key tradeoffs or STAR stories to review..." />
          <div className="sm:col-span-2 flex justify-end">
            <Button size="sm" disabled={!form.topic.trim()} loading={createPrep.isPending} onClick={handleAdd}>
              <Plus size={13} /> Add Topic
            </Button>
          </div>
        </div>
      </Card>

      {items.length === 0 ? (
        <EmptyState icon={Award} title="No prep items yet" body="Track behavioral questions, system design drills, and company research here." />
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <Card key={item.prepItemId}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={cn('text-sm font-semibold', tc.t1)}>{item.topic}</p>
                    <Badge variant="default">{item.category}</Badge>
                    {item.companyName && <Badge variant="cyan">{item.companyName}</Badge>}
                  </div>
                  {item.notes && <p className={cn('text-xs mt-1', tc.t3)}>{item.notes}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => updatePrep.mutate({ id: item.prepItemId, status: NEXT_STATUS[item.status] })}
                  >
                    <CheckCircle2 size={12} /> {item.status}
                  </Button>
                  <button onClick={() => deletePrep.mutate(item.prepItemId)} className={cn('p-2 rounded-lg cursor-pointer', tc.t4, 'hover:text-rose-400')}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

// ── 7. System Diagnostics & Ops Inspector ─────────────────────────────────────

function DiagnosticsPanel() {
  const tc = useTC();
  const { data: diag, isLoading } = useSystemDiagnostics();
  const releaseLease = useReleaseLease();

  if (isLoading || !diag) return <LoadingSpinner />;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>SQLite WAL Engine & Table Counts</CardTitle>
          <Badge variant="success">{diag.journalMode.toUpperCase()}</Badge>
        </CardHeader>
        <p className={cn('text-xs mb-3 break-all', tc.t4)}>
          DB Path: <code className={tc.t2}>{diag.dbPath}</code> · {(diag.dbSizeBytes / 1024).toFixed(1)} KB
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
          {Object.entries(diag.tableCounts).map(([table, count]) => (
            <div key={table} className={cn('p-2.5 rounded-xl border', tc.d ? 'bg-white/[0.025] border-white/[0.07]' : 'bg-slate-50 border-slate-200')}>
              <p className={cn('text-[10px] truncate', tc.t4)}>{table}</p>
              <p className={cn('text-sm font-bold font-mono-num', tc.t1)}>{count}</p>
            </div>
          ))}
        </div>
      </Card>

      {diag.agentProviders && (
        <Card>
          <CardHeader>
            <CardTitle>Local Models & Agent CLI Detection</CardTitle>
            <Badge variant="cyan">preferred: {diag.agentProviders.preferred}</Badge>
          </CardHeader>
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant={diag.agentProviders.ollama ? 'success' : 'default'}>
              Ollama ({diag.agentProviders.ollamaModel}): {diag.agentProviders.ollama ? 'Ready' : 'Offline'}
            </Badge>
            <Badge variant={diag.agentProviders.claudeCli ? 'success' : 'default'}>
              claude CLI: {diag.agentProviders.claudeCli ? 'Detected' : 'Not found'}
            </Badge>
            <Badge variant={diag.agentProviders.agyCli ? 'success' : 'default'}>
              agy CLI: {diag.agentProviders.agyCli ? 'Detected' : 'Not found'}
            </Badge>
            <Badge variant={diag.agentProviders.codexCli ? 'success' : 'default'}>
              codex CLI: {diag.agentProviders.codexCli ? 'Detected' : 'Not found'}
            </Badge>
            <Badge variant={diag.agentProviders.anthropic ? 'success' : 'default'}>
              Anthropic API: {diag.agentProviders.anthropic ? 'Key set' : 'Unset'}
            </Badge>
            <Badge variant={diag.agentProviders.gemini ? 'success' : 'default'}>
              Gemini API: {diag.agentProviders.gemini ? 'Key set' : 'Unset'}
            </Badge>
            <Badge variant={diag.agentProviders.openai ? 'success' : 'default'}>
              OpenAI API: {diag.agentProviders.openai ? 'Key set' : 'Unset'}
            </Badge>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Active Atomic Leases ({diag.activeLeases.length})</CardTitle>
          </CardHeader>
          {diag.activeLeases.length === 0 ? (
            <p className={cn('text-xs', tc.t4)}>No active posting leases held right now.</p>
          ) : (
            <div className="space-y-2">
              {diag.activeLeases.map((lease) => (
                <div key={lease.claimKey} className={cn('flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs', tc.d ? 'border-white/[0.07]' : 'border-slate-200')}>
                  <div className="min-w-0">
                    <p className={cn('font-mono truncate', tc.t1)}>{lease.claimKey}</p>
                    <p className={tc.t4}>run: {lease.ownerRunId} · expires {formatRelative(lease.expiresAt)}</p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => releaseLease.mutate(lease.claimKey)}>
                    <Unlock size={12} /> Release
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Vigil Queue & Deferred ({diag.deferredJobs.length})</CardTitle>
          </CardHeader>
          <div className="flex flex-wrap gap-2 mb-3">
            <Badge variant="default">Pending: {diag.vigilQueueSummary.pending}</Badge>
            <Badge variant="cyan">Applying: {diag.vigilQueueSummary.applying}</Badge>
            <Badge variant="success">Applied: {diag.vigilQueueSummary.applied}</Badge>
            <Badge variant="error">Failed: {diag.vigilQueueSummary.failed}</Badge>
            <Badge variant="warning">Skipped: {diag.vigilQueueSummary.skipped}</Badge>
          </div>
          {diag.deferredJobs.length === 0 ? (
            <p className={cn('text-xs', tc.t4)}>No deferred jobs waiting on cooldown.</p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {diag.deferredJobs.map((d) => (
                <div key={d.deferredJobId} className={cn('text-xs p-2 rounded-lg border', tc.d ? 'border-white/[0.06]' : 'border-slate-200')}>
                  <span className={cn('font-semibold', tc.t1)}>{d.companyName}</span> — {d.jobTitle} ({d.reason})
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Pilot Runs ({diag.recentPilotRuns.length})</CardTitle>
        </CardHeader>
        {diag.recentPilotRuns.length === 0 ? (
          <p className={cn('text-xs', tc.t4)}>No Pilot runs recorded yet.</p>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {diag.recentPilotRuns.map((run) => (
              <div key={run.pilotRunId} className={cn('flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border text-xs', tc.d ? 'border-white/[0.07]' : 'border-slate-200')}>
                <div>
                  <span className={cn('font-semibold', tc.t1)}>{run.companyName}</span> — {run.jobTitle}
                  <p className={tc.t4}>{run.mode} · {run.fieldsFilled} filled · {formatRelative(run.startedAt)}</p>
                </div>
                <Badge variant={run.status === 'SUBMITTED' ? 'success' : run.status === 'FAILED' ? 'error' : 'warning'}>
                  {run.status}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
