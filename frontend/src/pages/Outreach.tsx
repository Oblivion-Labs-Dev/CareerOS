import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Mail,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import {
  useDiscoverProspects,
  useImportProspects,
  useOutreachDrafts,
  useOutreachProspects,
  useOutreachStatus,
  usePromoteDraftToLive,
  useRunOutreachBatch,
  useUpdateOutreachSettings,
} from '../api/hooks';
import { EmptyState, LoadingSpinner, TopBar } from '../components/layout/Sidebar';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { CompanyAvatar } from '../components/ui/CompanyAvatar';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { useTC } from '../lib/tc';
import { useToast } from '../lib/toast';
import { cn, formatRelative } from '../lib/utils';

export function Outreach() {
  const tc = useTC();
  const toast = useToast();
  const { data: status, isLoading: statusLoading } = useOutreachStatus();
  const { data: drafts = [], isLoading: draftsLoading } = useOutreachDrafts();
  const { data: prospects = [], isLoading: prospectsLoading } = useOutreachProspects();

  const updateSettings = useUpdateOutreachSettings();
  const discover = useDiscoverProspects();
  const runBatch = useRunOutreachBatch();
  const importProspects = useImportProspects();
  const promoteDraft = usePromoteDraftToLive();

  const [tab, setTab] = useState<'drafts' | 'prospects'>('drafts');
  const [expandedDraftId, setExpandedDraftId] = useState<string | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [manualForm, setManualForm] = useState({
    name: '',
    email: '',
    title: 'Engineering Manager',
    companyName: '',
    roleHiringFor: 'Software Engineer',
    contextSnippet: '',
  });

  const settings = status?.settings;

  const handleRun20 = () => {
    runBatch.mutate(
      { count: settings?.dailyLimit ?? 20 },
      {
        onSuccess: (res) => {
          toast({
            message: `Drafted ${res.draftedCount} personalized emails in Gmail${res.digestSent ? ' + sent daily digest' : ''}`,
            variant: 'success',
          });
        },
        onError: (err) => {
          toast({ message: err instanceof Error ? err.message : 'Outreach run failed', variant: 'error' });
        },
      },
    );
  };

  const handleDiscover = () => {
    discover.mutate(undefined, {
      onSuccess: (res) => {
        toast({
          message: `Discovered ${res.discoveredCount} new hiring contacts (${res.totalNewProspects} ready)`,
          variant: 'success',
        });
      },
      onError: (err) => {
        toast({ message: err instanceof Error ? err.message : 'Discovery failed', variant: 'error' });
      },
    });
  };

  const handleImportSubmit = () => {
    const hasCsv = csvText.trim().length > 0;
    const hasManual = manualForm.email.trim().length > 0 && manualForm.companyName.trim().length > 0;
    if (!hasCsv && !hasManual) return;

    importProspects.mutate(
      {
        csv: hasCsv ? csvText : undefined,
        prospects: hasManual ? [manualForm] : undefined,
      },
      {
        onSuccess: (res) => {
          toast({ message: `Imported ${res.importedCount} prospect(s)`, variant: 'success' });
          setCsvText('');
          setManualForm({
            name: '',
            email: '',
            title: 'Engineering Manager',
            companyName: '',
            roleHiringFor: 'Software Engineer',
            contextSnippet: '',
          });
          setShowImportModal(false);
        },
      },
    );
  };

  const toggleSetting = (key: 'enabled' | 'safeReviewMode' | 'sendDigestEmail' | 'attachResume', next: boolean) => {
    updateSettings.mutate({ [key]: next });
  };

  return (
    <div className="lg:ml-60 p-4 sm:p-6 xl:p-8">
      <TopBar
        title="Outreach"
        subtitle="Real hiring-manager prospecting · 20 personalized Gmail drafts daily"
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowImportModal(true)}>
              <Upload size={13} /> Import CSV / Contact
            </Button>
            <Button variant="secondary" size="sm" loading={discover.isPending} onClick={handleDiscover}>
              <Users size={13} /> Discover Prospects
            </Button>
            <Button size="sm" loading={runBatch.isPending || status?.running} onClick={handleRun20}>
              <Sparkles size={13} /> Draft {settings?.dailyLimit ?? 20} Emails Now
            </Button>
          </>
        }
      />

      {/* Status KPI tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5">
        <div className={cn('p-4', tc.statMint)}>
          <div className="flex items-center justify-between mb-1">
            <span className={cn('text-xs font-semibold', tc.t4)}>Gmail Connection</span>
            <Mail size={15} className={tc.mint} />
          </div>
          <p className={cn('text-lg font-bold font-display truncate', tc.t1)}>
            {status?.gmailConfigured ? 'Connected' : 'Missing Env'}
          </p>
          <p className={cn('text-[11px] truncate mt-0.5', tc.t4)}>
            {status?.gmailUser ?? 'Configure GMAIL_USER'}
          </p>
        </div>

        <div className={cn('p-4', tc.statAmber)}>
          <div className="flex items-center justify-between mb-1">
            <span className={cn('text-xs font-semibold', tc.t4)}>Delivery Mode</span>
            <ShieldCheck size={15} className={tc.amber} />
          </div>
          <p className={cn('text-lg font-bold font-display', tc.t1)}>
            {settings?.safeReviewMode ? 'Safe Review' : 'Live Prospects'}
          </p>
          <p className={cn('text-[11px] truncate mt-0.5', tc.t4)}>
            {settings?.safeReviewMode ? 'Drafts addressed to you first' : 'Drafts addressed to prospects'}
          </p>
        </div>

        <div className={cn('p-4', tc.statPurple)}>
          <div className="flex items-center justify-between mb-1">
            <span className={cn('text-xs font-semibold', tc.t4)}>Prospects Ready</span>
            <Users size={15} className={tc.purple} />
          </div>
          <p className={cn('text-lg font-bold font-mono-num', tc.t1)}>
            {status?.newProspects ?? 0} <span className={cn('text-xs font-normal', tc.t4)}>/ {status?.totalProspects ?? 0}</span>
          </p>
          <p className={cn('text-[11px] truncate mt-0.5', tc.t4)}>
            {status?.exploriumConfigured ? 'Explorium + HN + GitHub' : 'HN Hiring + Scout + GitHub'}
          </p>
        </div>

        <div className={cn('p-4', tc.statSky)}>
          <div className="flex items-center justify-between mb-1">
            <span className={cn('text-xs font-semibold', tc.t4)}>Gmail Drafts Created</span>
            <Clock size={15} className={tc.sky} />
          </div>
          <p className={cn('text-lg font-bold font-mono-num', tc.t1)}>
            {status?.draftsToday ?? 0} today{' '}
            <span className={cn('text-xs font-normal', tc.t4)}>({status?.totalDrafts ?? 0} total)</span>
          </p>
          <p className={cn('text-[11px] truncate mt-0.5', tc.t4)}>
            {settings?.lastRunAtUtc ? `Last run ${formatRelative(settings.lastRunAtUtc)}` : 'Not run yet'}
          </p>
        </div>
      </div>

      {/* Controls bar */}
      {settings && (
        <div className={cn('p-4 mb-5 flex flex-wrap items-center justify-between gap-3', tc.card)}>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => toggleSetting('enabled', !settings.enabled)}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs border transition-all cursor-pointer',
                settings.enabled ? tc.filterActive : tc.filterInactive,
              )}
            >
              Daily Auto-Draft: {settings.enabled ? 'ON' : 'OFF'}
            </button>
            <button
              onClick={() => toggleSetting('safeReviewMode', !settings.safeReviewMode)}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs border transition-all cursor-pointer',
                settings.safeReviewMode ? tc.filterActive : tc.filterInactive,
              )}
            >
              Safe Review Mode: {settings.safeReviewMode ? 'ON (To Me)' : 'OFF (Live)'}
            </button>
            <button
              onClick={() => toggleSetting('attachResume', !settings.attachResume)}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs border transition-all cursor-pointer',
                settings.attachResume ? tc.filterActive : tc.filterInactive,
              )}
            >
              Attach Resume PDF: {settings.attachResume ? 'ON' : 'OFF'}
            </button>
            <button
              onClick={() => toggleSetting('sendDigestEmail', !settings.sendDigestEmail)}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs border transition-all cursor-pointer',
                settings.sendDigestEmail ? tc.filterActive : tc.filterInactive,
              )}
            >
              Daily Digest Email: {settings.sendDigestEmail ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <label className={cn('flex items-center gap-1.5', tc.t4)}>
              Daily Limit
              <input
                type="number"
                min={1}
                max={50}
                value={settings.dailyLimit}
                onChange={(e) =>
                  updateSettings.mutate({ dailyLimit: Math.max(1, Math.min(50, Number(e.target.value) || 20)) })
                }
                className={cn('w-16 px-2 py-1 rounded-lg border text-center font-mono-num', tc.d ? 'bg-white/5 border-white/10 text-white' : 'bg-white border-slate-200 text-slate-800')}
              />
            </label>
            <label className={cn('flex items-center gap-1.5', tc.t4)}>
              Run Hour
              <input
                type="number"
                min={0}
                max={23}
                value={settings.dailyRunHour}
                onChange={(e) =>
                  updateSettings.mutate({ dailyRunHour: Math.max(0, Math.min(23, Number(e.target.value) || 9)) })
                }
                className={cn('w-14 px-2 py-1 rounded-lg border text-center font-mono-num', tc.d ? 'bg-white/5 border-white/10 text-white' : 'bg-white border-slate-200 text-slate-800')}
              />
            </label>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className={cn('inline-flex gap-1 mb-5', tc.tabBar)}>
        <button
          onClick={() => setTab('drafts')}
          className={cn('px-4 py-1.5 rounded-[12px] text-xs cursor-pointer transition-all', tab === 'drafts' ? tc.tabActive : tc.tabInactive)}
        >
          Gmail Drafts ({drafts.length})
        </button>
        <button
          onClick={() => setTab('prospects')}
          className={cn('px-4 py-1.5 rounded-[12px] text-xs cursor-pointer transition-all', tab === 'prospects' ? tc.tabActive : tc.tabInactive)}
        >
          Prospects ({prospects.length})
        </button>
      </div>

      {/* Content */}
      {statusLoading || (tab === 'drafts' ? draftsLoading : prospectsLoading) ? (
        <LoadingSpinner />
      ) : tab === 'drafts' ? (
        drafts.length === 0 ? (
          <EmptyState
            icon={Mail}
            title="No outreach drafts yet"
            body='Click "Draft 20 Emails Now" to discover real hiring contacts, write personalized emails with your resume/GitHub/portfolio, and save them to Gmail Drafts.'
          />
        ) : (
          <div className="space-y-3">
            {drafts.map((d) => {
              const expanded = expandedDraftId === d.draftId;
              return (
                <div key={d.draftId} className={cn('p-4 transition-all', tc.card)}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <CompanyAvatar name={d.companyName} size={36} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cn('text-sm font-bold truncate', tc.t1)}>{d.companyName}</span>
                          <span className={cn('text-xs font-medium truncate', tc.t3)}>
                            {d.prospectName} · {d.prospectTitle}
                          </span>
                          <Badge
                            variant={
                              d.status === 'DRAFTED_LIVE' ? 'success' : d.status === 'DRAFTED_SAFE' ? 'warning' : 'error'
                            }
                          >
                            {d.status === 'DRAFTED_LIVE'
                              ? 'Live Gmail Draft'
                              : d.status === 'DRAFTED_SAFE'
                                ? 'Safe Review Draft'
                                : 'Failed'}
                          </Badge>
                          <Badge variant="cyan">{d.llmProvider}</Badge>
                        </div>
                        <p className={cn('text-xs mt-1 truncate', tc.t2)}>
                          <strong>Subject:</strong> {d.subject}
                        </p>
                        <p className={cn('text-[11px] mt-0.5 truncate', tc.t4)}>
                          Intended: {d.prospectEmail} · Role: {d.roleHiringFor} · {formatRelative(d.createdAtUtc)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      {d.sourceUrl && (
                        <a
                          href={d.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={cn('p-2 rounded-xl border text-xs', tc.d ? 'border-white/10 text-slate-300 hover:bg-white/5' : 'border-slate-200 text-slate-600 hover:bg-slate-50')}
                          title="Open source post"
                        >
                          <ExternalLink size={13} />
                        </a>
                      )}
                      {d.status === 'DRAFTED_SAFE' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={promoteDraft.isPending}
                          onClick={() =>
                            promoteDraft.mutate(d.draftId, {
                              onSuccess: () =>
                                toast({
                                  message: `Created live Gmail draft addressed to ${d.prospectEmail}`,
                                  variant: 'success',
                                }),
                            })
                          }
                        >
                          <Send size={12} /> Promote to Live Draft
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setExpandedDraftId(expanded ? null : d.draftId)}
                      >
                        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </Button>
                    </div>
                  </div>

                  {expanded && (
                    <pre
                      className={cn(
                        'mt-3 p-3.5 rounded-xl text-xs whitespace-pre-wrap font-sans leading-relaxed border',
                        tc.d ? 'bg-white/[0.03] border-white/[0.08] text-slate-200' : 'bg-slate-50 border-slate-200/80 text-slate-700',
                      )}
                    >
                      {d.body}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : prospects.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No prospects discovered yet"
          body='Click "Discover Prospects" to pull real hiring contacts from HN Who is Hiring, Scout jobs, GitHub, and Explorium (or import a Vibe Prospecting CSV).'
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {prospects.map((p) => (
            <div key={p.prospectId} className={cn(tc.jobCard)}>
              <div className="flex items-start gap-3">
                <CompanyAvatar name={p.companyName} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={cn('text-sm font-semibold truncate', tc.t1)}>{p.name}</h3>
                    <Badge variant={p.status === 'DRAFTED' ? 'success' : 'info'}>
                      {p.status === 'DRAFTED' && <CheckCircle2 size={10} />}
                      {p.status}
                    </Badge>
                  </div>
                  <p className={cn('text-xs truncate', tc.purple)}>
                    {p.title} @ {p.companyName}
                  </p>
                  <p className={cn('text-[11px] truncate mt-0.5 font-mono-num', tc.t4)}>{p.email}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Badge variant="purple">{p.source}</Badge>
                <Badge variant="default">{p.matchScore}% match</Badge>
                {p.techStack.slice(0, 4).map((t) => (
                  <span key={t} className={cn('text-[10px] px-2 py-0.5 rounded-full border', tc.locationTag)}>
                    {t}
                  </span>
                ))}
              </div>

              <p className={cn('text-xs line-clamp-3', tc.t3)}>
                <strong>Hiring:</strong> {p.roleHiringFor} ({p.locationText}) — {p.contextSnippet}
              </p>

              {p.sourceUrl && (
                <a
                  href={p.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn('text-xs inline-flex items-center gap-1 mt-auto', tc.link)}
                >
                  <ExternalLink size={11} /> View source
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Import Modal (Vibe Prospecting CSV or Single Contact) */}
      <Modal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        title="Import Vibe Prospecting CSV or Contact"
        size="lg"
      >
        <div className="space-y-4">
          <div>
            <label className={cn('text-xs font-medium uppercase tracking-wide mb-1.5 block', tc.t4)}>
              Paste CSV (columns: name, email, title, company, role, location, notes)
            </label>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={'name,email,title,company,role,location\nJane Doe,jane@acme.com,VP Engineering,Acme AI,Backend Engineer,Seattle WA'}
              className={cn(
                'w-full rounded-xl p-3 text-xs border outline-none font-mono',
                tc.d ? 'bg-white/5 border-white/10 text-slate-200' : 'bg-white border-slate-200 text-slate-800',
              )}
            />
          </div>

          <div className={cn('border-t pt-4', tc.d ? 'border-white/10' : 'border-slate-100')}>
            <p className={cn('text-xs font-semibold uppercase tracking-wide mb-3', tc.t4)}>
              Or Add Single Hiring Contact
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Name"
                value={manualForm.name}
                onChange={(e) => setManualForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Jane Doe"
              />
              <Input
                label="Email"
                value={manualForm.email}
                onChange={(e) => setManualForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="jane@acme.com"
              />
              <Input
                label="Company"
                value={manualForm.companyName}
                onChange={(e) => setManualForm((p) => ({ ...p, companyName: e.target.value }))}
                placeholder="Acme AI"
              />
              <Input
                label="Role Hiring For"
                value={manualForm.roleHiringFor}
                onChange={(e) => setManualForm((p) => ({ ...p, roleHiringFor: e.target.value }))}
                placeholder="Backend Engineer"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setShowImportModal(false)}>
              Cancel
            </Button>
            <Button size="sm" loading={importProspects.isPending} onClick={handleImportSubmit}>
              Import
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
