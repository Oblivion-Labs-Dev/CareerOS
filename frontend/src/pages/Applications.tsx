import { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Briefcase, ChevronDown, ExternalLink, Filter, Hand, Mail, Search, Trash2, X } from 'lucide-react';
import { useDeleteLedgerEntry, useLedgerEntries, useOpenForUser, useProfiles, useRunEmailSync, useUpdateStage } from '../api/hooks';
import { TopBar, EmptyState, LoadingSpinner } from '../components/layout/Sidebar';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { CompanyAvatar } from '../components/ui/CompanyAvatar';
import { ApplicationLifecycleStage, type ApplicationTrackerEntry } from '../types';
import { useTC } from '../lib/tc';
import { useToast } from '../lib/toast';
import { cn, formatRelative } from '../lib/utils';

type ViewMode = 'kanban' | 'table';

const STAGE_CONFIG: Record<
  ApplicationLifecycleStage,
  { label: string; color: string; badgeVariant: 'default' | 'success' | 'warning' | 'error' | 'info' | 'purple' | 'cyan' }
> = {
  [ApplicationLifecycleStage.Queued]:                 { label: 'Queued',       color: '#6366f1', badgeVariant: 'default' },
  [ApplicationLifecycleStage.Applying]:               { label: 'Applying',     color: '#22d3ee', badgeVariant: 'cyan' },
  [ApplicationLifecycleStage.DraftReady]:             { label: 'Draft Ready',  color: '#a78bfa', badgeVariant: 'purple' },
  [ApplicationLifecycleStage.ActionRequired]:         { label: 'Action Needed', color: '#f59e0b', badgeVariant: 'warning' },
  [ApplicationLifecycleStage.Submitted]:              { label: 'Submitted',    color: '#10b981', badgeVariant: 'success' },
  [ApplicationLifecycleStage.SubmissionUnknown]:      { label: 'Not Confirmed', color: '#f59e0b', badgeVariant: 'warning' },
  [ApplicationLifecycleStage.NeedsReview]:            { label: 'Needs Review', color: '#f97316', badgeVariant: 'warning' },
  [ApplicationLifecycleStage.Ineligible]:             { label: 'Ineligible',   color: '#64748b', badgeVariant: 'default' },
  [ApplicationLifecycleStage.AcknowledgedByEmployer]: { label: 'Acknowledged', color: '#06b6d4', badgeVariant: 'cyan' },
  [ApplicationLifecycleStage.InterviewScheduled]:     { label: 'Interview',    color: '#8b5cf6', badgeVariant: 'purple' },
  [ApplicationLifecycleStage.Rejected]:               { label: 'Rejected',     color: '#ef4444', badgeVariant: 'error' },
  [ApplicationLifecycleStage.OfferReceived]:          { label: 'Offer',        color: '#f59e0b', badgeVariant: 'warning' },
  [ApplicationLifecycleStage.Withdrawn]:              { label: 'Withdrawn',    color: '#475569', badgeVariant: 'default' },
};

const HIDDEN_STAGES = new Set<ApplicationLifecycleStage>([
  ApplicationLifecycleStage.NeedsReview,
  ApplicationLifecycleStage.SubmissionUnknown,
]);

const KANBAN_COLUMNS = [
  ApplicationLifecycleStage.ActionRequired,
  ApplicationLifecycleStage.Submitted,
  ApplicationLifecycleStage.AcknowledgedByEmployer,
  ApplicationLifecycleStage.InterviewScheduled,
  ApplicationLifecycleStage.OfferReceived,
];

const ALL_STAGES = Object.values(ApplicationLifecycleStage).filter((s) => !HIDDEN_STAGES.has(s));

export function Applications() {
  const tc = useTC();
  const toast = useToast();
  const { data: profiles } = useProfiles();
  const profileId = profiles?.[0]?.candidateProfileId;
  const { data: entries = [], isLoading } = useLedgerEntries(profileId);
  const updateStage = useUpdateStage();
  const deleteEntry = useDeleteLedgerEntry();
  const runEmailSync = useRunEmailSync();
  const [view, setView] = useState<ViewMode>('kanban');
  const [filterStage, setFilterStage] = useState<ApplicationLifecycleStage | 'all'>('all');
  const [originFilter, setOriginFilter] = useState<'all' | 'AUTOPILOT' | 'MANUAL'>('all');
  const [search, setSearch] = useState('');

  const visibleEntries = useMemo(
    () => entries.filter((e) => !HIDDEN_STAGES.has(e.currentLifecycleStage)),
    [entries],
  );

  const isManualEntry = (e: ApplicationTrackerEntry) => e.applicationOrigin === 'MANUAL';

  const manualTotal = useMemo(() => visibleEntries.filter(isManualEntry).length, [visibleEntries]);
  const autoTotal = visibleEntries.length - manualTotal;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleEntries.filter((e) => {
      if (originFilter === 'MANUAL' && !isManualEntry(e)) return false;
      if (originFilter === 'AUTOPILOT' && isManualEntry(e)) return false;
      if (filterStage !== 'all' && e.currentLifecycleStage !== filterStage) return false;
      if (q && ![e.companyName, e.jobTitle, e.sourcePlatform ?? '', e.notes ?? ''].join(' ').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [visibleEntries, originFilter, filterStage, search]);

  const counts = useMemo(() => {
    const c = {
      submitted: 0,
      acknowledged: 0,
      interview: 0,
      offer: 0,
    };
    visibleEntries.forEach((e) => {
      if (e.currentLifecycleStage === ApplicationLifecycleStage.Submitted) c.submitted++;
      else if (e.currentLifecycleStage === ApplicationLifecycleStage.AcknowledgedByEmployer) c.acknowledged++;
      else if (e.currentLifecycleStage === ApplicationLifecycleStage.InterviewScheduled) c.interview++;
      else if (e.currentLifecycleStage === ApplicationLifecycleStage.OfferReceived) c.offer++;
    });
    return c;
  }, [visibleEntries]);

  const handleStageChange = (id: string, stage: string) => {
    updateStage.mutate(
      { id, stage },
      { onSuccess: () => toast({ message: `Updated stage to ${STAGE_CONFIG[stage as ApplicationLifecycleStage]?.label ?? stage}`, variant: 'success' }) },
    );
  };

  const handleDelete = (entry: ApplicationTrackerEntry) => {
    deleteEntry.mutate(entry.applicationTrackerEntryId, {
      onSuccess: () => toast({ message: `Removed ${entry.companyName} — ${entry.jobTitle}`, variant: 'default' }),
    });
  };

  if (isLoading) {
    return (
      <div className="lg:ml-60 p-4 sm:p-6 xl:p-8">
        <TopBar title="Applications" />
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="lg:ml-60 p-4 sm:p-6 xl:p-8">
      <TopBar
        title="Applications"
        subtitle={`${visibleEntries.length} total tracked · ${autoTotal} autopilot · ${manualTotal} manual`}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              loading={runEmailSync.isPending}
              onClick={() =>
                runEmailSync.mutate(
                  { candidateProfileId: profileId, lookbackDays: 14 },
                  {
                    onSuccess: (res) => {
                      if (res.error) {
                        toast({ message: res.error, variant: 'error' });
                      } else if (res.newManualLogged > 0 || res.autoConfirmed > 0 || res.stagesUpdated > 0) {
                        toast({
                          message: `Inbox synced: +${res.newManualLogged} manual · ${res.autoConfirmed} auto confirmed · ${res.stagesUpdated} stage updated`,
                          variant: 'success',
                        });
                      } else {
                        toast({
                          message: `Inbox scanned (${res.scannedEmails} emails) — everything up to date`,
                          variant: 'default',
                        });
                      }
                    },
                  },
                )
              }
            >
              <Mail size={13} /> {runEmailSync.isPending ? 'Syncing…' : 'Sync Inbox'}
            </Button>
          </>
        }
      />

      {/* Summary KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {[
          { label: 'Submitted', value: counts.submitted, color: tc.mint, stage: ApplicationLifecycleStage.Submitted },
          { label: 'Acknowledged', value: counts.acknowledged, color: tc.sky, stage: ApplicationLifecycleStage.AcknowledgedByEmployer },
          { label: 'Interviews', value: counts.interview, color: tc.purple, stage: ApplicationLifecycleStage.InterviewScheduled },
          { label: 'Offers', value: counts.offer, color: tc.amber, stage: ApplicationLifecycleStage.OfferReceived },
        ].map((s) => (
          <button
            key={s.label}
            onClick={() => {
              setFilterStage((curr) => (curr === s.stage ? 'all' : s.stage));
              setView('table');
            }}
            className={cn(
              'p-3.5 rounded-2xl text-left transition-all cursor-pointer flex items-center justify-between',
              tc.card,
              filterStage === s.stage && (tc.d ? 'ring-1 ring-indigo-400/50' : 'ring-1 ring-indigo-400'),
            )}
          >
            <div>
              <p className={cn('text-[11px] font-semibold uppercase tracking-wider', tc.t4)}>{s.label}</p>
              <p className={cn('text-2xl font-bold font-mono-num mt-0.5', s.color)}>{s.value}</p>
            </div>
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div className={cn('flex flex-wrap items-center gap-3 mb-5 p-3 rounded-2xl', tc.card)}>
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className={cn('absolute left-3 top-1/2 -translate-y-1/2', tc.t4)} />
          <input
            className={cn(tc.searchInput, 'pl-9')}
            placeholder="Search by company or job title…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button onClick={() => setSearch('')} className={cn('absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer', tc.t4)}>
              <X size={12} />
            </button>
          )}
        </div>

        {/* Origin filter */}
        <div className={cn('flex p-0.5', tc.tabBar)}>
          {([
            ['all', `All (${visibleEntries.length})`],
            ['AUTOPILOT', `Autopilot (${autoTotal})`],
            ['MANUAL', `Manual (${manualTotal})`],
          ] as const).map(([val, label]) => (
            <button
              key={val}
              onClick={() => setOriginFilter(val)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer flex items-center gap-1.5',
                originFilter === val ? tc.tabActive : tc.tabInactive,
              )}
            >
              {val === 'AUTOPILOT' && <Bot size={11} />}
              {val === 'MANUAL' && <Hand size={11} />}
              {label}
            </button>
          ))}
        </div>

        <div className={cn('flex p-0.5', tc.tabBar)}>
          {(['kanban', 'table'] as ViewMode[]).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={cn(
                'px-3.5 py-1.5 rounded-lg text-xs capitalize transition-all cursor-pointer',
                view === v ? tc.tabActive : tc.tabInactive,
              )}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {visibleEntries.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No applications yet"
          body="Start Autopilot or queue jobs to begin tracking your application lifecycle."
        />
      ) : view === 'kanban' ? (
        <KanbanView entries={filtered} onStageChange={handleStageChange} onDelete={handleDelete} />
      ) : (
        <TableView
          entries={filtered}
          filterStage={filterStage}
          onFilterChange={setFilterStage}
          onStageChange={handleStageChange}
          onDelete={handleDelete}
        />
      )}
    </div>
  );
}

// ── Kanban view ───────────────────────────────────────────────────────────────

function KanbanView({
  entries,
  onStageChange,
  onDelete,
}: {
  entries: ApplicationTrackerEntry[];
  onStageChange: (id: string, stage: string) => void;
  onDelete: (entry: ApplicationTrackerEntry) => void;
}) {
  const tc = useTC();
  const toast = useToast();
  const openForUser = useOpenForUser();
  return (
    <div className="flex gap-3.5 overflow-x-auto pb-4">
      {KANBAN_COLUMNS.map((stage) => {
        const cfg = STAGE_CONFIG[stage];
        const col = entries.filter((e) => e.currentLifecycleStage === stage);
        return (
          <div
            key={stage}
            className={cn(
              'flex-shrink-0 w-64 rounded-2xl p-3 border',
              tc.d ? 'bg-white/[0.02] border-white/[0.07]' : 'bg-white/70 border-slate-200/70',
            )}
          >
            <div className="flex items-center gap-2 mb-3 px-1">
              <span className="w-2 h-2 rounded-full" style={{ background: cfg.color }} />
              <span className={cn('text-xs font-bold uppercase tracking-wider', tc.kanbanHeader)}>{cfg.label}</span>
              <span className={cn('ml-auto', tc.kanbanCount)}>{col.length}</span>
            </div>
            <div className="space-y-2.5 min-h-24 max-h-[60vh] overflow-y-auto pr-0.5">
              {col.map((entry) => (
                <div key={entry.applicationTrackerEntryId} className={tc.kanbanCard}>
                  <div className="flex items-start gap-2.5">
                    <CompanyAvatar name={entry.companyName} size={30} />
                    <div className="flex-1 min-w-0">
                      <p className={cn('text-xs font-semibold leading-snug truncate', tc.t1)}>{entry.jobTitle}</p>
                      <p className={cn('text-[11px] mt-0.5 truncate font-medium', tc.purple)}>{entry.companyName}</p>
                    </div>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                      <a
                        href={entry.applyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn('p-1 rounded-md', tc.d ? 'text-slate-400 hover:text-indigo-300' : 'text-slate-400 hover:text-indigo-600')}
                      >
                        <ExternalLink size={11} />
                      </a>
                      <button
                        onClick={() => onDelete(entry)}
                        className={cn('p-1 rounded-md cursor-pointer', tc.d ? 'text-slate-500 hover:text-red-400' : 'text-slate-400 hover:text-red-600')}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1.5 mt-2">
                    <div className="flex items-center gap-1 flex-wrap">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded-full border',
                        entry.applicationOrigin === 'MANUAL'
                          ? tc.d
                            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25'
                            : 'bg-cyan-50 text-cyan-700 border-cyan-200'
                          : tc.d
                            ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/25'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200',
                      )}
                    >
                      {entry.applicationOrigin === 'MANUAL' ? (
                        <><Hand size={8} /> Manual{entry.sourcePlatform ? ` · ${entry.sourcePlatform}` : ''}</>
                      ) : (
                        <><Bot size={8} /> Autopilot</>
                      )}
                    </span>
                    {entry.profileLabel && (
                      <Badge
                        variant={
                          entry.profileLabel === 'AI'
                            ? 'purple'
                            : entry.profileLabel === 'NewGrad'
                              ? 'cyan'
                              : entry.profileLabel === 'SDE'
                                ? 'info'
                                : 'default'
                        }
                        className="text-[9px] px-1.5 py-0"
                      >
                        {entry.profileLabel}
                      </Badge>
                    )}
                    </div>
                    <p className={cn('text-[10px]', tc.t5)}>{formatRelative(entry.stageLastUpdatedAtUtc)}</p>
                  </div>
                  {entry.currentLifecycleStage === ApplicationLifecycleStage.ActionRequired && (
                    <div className="mt-2 pt-2 border-t border-white/10 space-y-1.5">
                      {entry.notes && (
                        <p className={cn('text-[10px] leading-snug', tc.d ? 'text-amber-300' : 'text-amber-700')}>
                          {entry.notes}
                        </p>
                      )}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            toast({ message: `Opening pre-filled form for ${entry.companyName}…` });
                            openForUser.mutate({
                              candidateProfileId: entry.candidateProfileId,
                              jobListingId: entry.jobListingId,
                              applyUrl: entry.applyUrl,
                              applyProfileId: entry.applyProfileId ?? null,
                              profileLabel: entry.profileLabel ?? null,
                              companyName: entry.companyName,
                              jobTitle: entry.jobTitle,
                            });
                          }}
                          className={cn(
                            'flex-1 text-[10px] font-semibold px-2 py-1 rounded-lg cursor-pointer transition-colors',
                            tc.d ? 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/30' : 'bg-amber-500 text-white hover:bg-amber-600',
                          )}
                        >
                          Open Filled Form
                        </button>
                        <button
                          type="button"
                          onClick={() => onStageChange(entry.applicationTrackerEntryId, ApplicationLifecycleStage.Submitted)}
                          className={cn(
                            'text-[10px] font-semibold px-2 py-1 rounded-lg cursor-pointer transition-colors',
                            tc.d ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30' : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100',
                          )}
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  )}
                  <StageDropdown
                    entryId={entry.applicationTrackerEntryId}
                    current={entry.currentLifecycleStage}
                    onChange={onStageChange}
                  />
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Table view ────────────────────────────────────────────────────────────────

function TableView({
  entries,
  filterStage,
  onFilterChange,
  onStageChange,
  onDelete,
}: {
  entries: ApplicationTrackerEntry[];
  filterStage: ApplicationLifecycleStage | 'all';
  onFilterChange: (s: ApplicationLifecycleStage | 'all') => void;
  onStageChange: (id: string, stage: string) => void;
  onDelete: (entry: ApplicationTrackerEntry) => void;
}) {
  const tc = useTC();
  return (
    <div>
      <div className="flex items-center gap-2.5 mb-4 flex-wrap">
        <Filter size={13} className={tc.t4} />
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => onFilterChange('all')}
            className={cn(
              'px-2.5 py-1 rounded-lg text-xs border transition-all cursor-pointer',
              filterStage === 'all' ? tc.filterActive : tc.filterInactive,
            )}
          >
            All
          </button>
          {ALL_STAGES.map((s) => (
            <button
              key={s}
              onClick={() => onFilterChange(s)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-xs border transition-all cursor-pointer',
                filterStage === s ? tc.filterActive : tc.filterInactive,
              )}
            >
              {STAGE_CONFIG[s].label}
            </button>
          ))}
        </div>
      </div>

      <div className={cn('overflow-x-auto', tc.tableCard)}>
        <table className="w-full text-sm">
          <thead>
            <tr className={cn('border-b', tc.d ? 'border-white/[0.07]' : 'border-slate-100')}>
              {['Company & Role', 'Stage', 'Updated', 'Actions'].map((h) => (
                <th key={h} className={cn('text-left px-4 py-3 text-[11px] font-bold uppercase tracking-wider', tc.tableHeader)}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {entries.map((entry, i) => (
              <tr key={entry.applicationTrackerEntryId} className={cn(tc.tableRow, i === entries.length - 1 && 'border-0')}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <CompanyAvatar name={entry.companyName} size={32} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className={cn('text-sm font-semibold truncate', tc.tableCell)}>{entry.jobTitle}</p>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded-full border',
                            entry.applicationOrigin === 'MANUAL'
                              ? tc.d
                                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25'
                                : 'bg-cyan-50 text-cyan-700 border-cyan-200'
                              : tc.d
                                ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/25'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-200',
                          )}
                        >
                          {entry.applicationOrigin === 'MANUAL'
                            ? `Manual${entry.sourcePlatform ? ` · ${entry.sourcePlatform}` : ''}`
                            : 'Autopilot'}
                        </span>
                        {entry.profileLabel && (
                          <Badge
                            variant={
                              entry.profileLabel === 'AI'
                                ? 'purple'
                                : entry.profileLabel === 'NewGrad'
                                  ? 'cyan'
                                  : entry.profileLabel === 'SDE'
                                    ? 'info'
                                    : 'default'
                            }
                            className="text-[9px] px-1.5 py-0"
                          >
                            {entry.profileLabel}
                          </Badge>
                        )}
                      </div>
                      <p className={cn('text-xs font-medium', tc.tableCompany)}>
                        {entry.companyName}
                        {entry.locationText && <span className={cn('font-normal ml-1.5', tc.t4)}>· {entry.locationText}</span>}
                      </p>
                      {entry.notes && (
                        <p className={cn('text-[11px] mt-0.5 truncate max-w-md', tc.t4)}>{entry.notes}</p>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 w-48">
                  <StageDropdown
                    entryId={entry.applicationTrackerEntryId}
                    current={entry.currentLifecycleStage}
                    onChange={onStageChange}
                  />
                </td>
                <td className={cn('px-4 py-3 text-xs whitespace-nowrap', tc.t4)}>
                  {formatRelative(entry.stageLastUpdatedAtUtc)}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <a
                      href={entry.applyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn('p-1.5 rounded-lg transition-colors', tc.d ? 'text-slate-400 hover:text-indigo-300 hover:bg-white/5' : 'text-slate-400 hover:text-indigo-600 hover:bg-slate-100')}
                      title="Open job link"
                    >
                      <ExternalLink size={13} />
                    </a>
                    <button
                      onClick={() => onDelete(entry)}
                      className={cn('p-1.5 rounded-lg transition-colors cursor-pointer', tc.d ? 'text-slate-500 hover:text-red-400 hover:bg-red-500/10' : 'text-slate-400 hover:text-red-600 hover:bg-red-50')}
                      title="Delete entry"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Stage dropdown ────────────────────────────────────────────────────────────

function StageDropdown({
  entryId,
  current,
  onChange,
}: {
  entryId: string;
  current: ApplicationLifecycleStage;
  onChange: (id: string, stage: string) => void;
}) {
  const tc = useTC();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const cfg = STAGE_CONFIG[current];

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div ref={ref} className="relative mt-2">
      <button
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="flex items-center gap-1 w-full cursor-pointer"
      >
        <Badge variant={cfg.badgeVariant} className="text-[10px] flex-1 justify-start">
          {cfg.label}
        </Badge>
        <ChevronDown size={11} className={cn('transition-transform', tc.t4, open && 'rotate-180')} />
      </button>
      {open && (
        <div
          className={cn(
            'absolute top-full left-0 z-30 mt-1 w-44 rounded-xl border shadow-xl overflow-hidden max-h-60 overflow-y-auto',
            tc.d ? 'bg-[#121526] border-white/12' : 'bg-white border-slate-200 shadow-lg',
          )}
        >
          {ALL_STAGES.map((s) => (
            <button
              key={s}
              onClick={(e) => {
                e.stopPropagation();
                onChange(entryId, s);
                setOpen(false);
              }}
              className={cn(
                'w-full text-left px-3 py-2 text-xs transition-colors cursor-pointer flex items-center gap-2',
                s === current
                  ? tc.d
                    ? 'text-indigo-200 bg-indigo-500/20 font-semibold'
                    : 'text-indigo-700 bg-indigo-50 font-semibold'
                  : tc.d
                    ? 'text-slate-300 hover:bg-white/[0.06]'
                    : 'text-slate-700 hover:bg-slate-50',
              )}
            >
              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: STAGE_CONFIG[s].color }} />
              {STAGE_CONFIG[s].label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
