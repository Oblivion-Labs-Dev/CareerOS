import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  DollarSign,
  ExternalLink,
  FileCheck2,
  Layers,
  MapPin,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  useBoards,
  useCreateBoard,
  useEnqueueJob,
  useJobDetail,
  useJobPay,
  useLedgerEntries,
  useMatches,
  useProfiles,
  useRefreshAllBoards,
  useRefreshBoard,
  useResumeAtsMatch,
  useStartAssistedFill,
  useVigilQueue,
} from '../api/hooks';
import { TopBar, EmptyState, LoadingSpinner } from '../components/layout/Sidebar';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Modal } from '../components/ui/Modal';
import { Badge } from '../components/ui/Badge';
import { CompanyAvatar } from '../components/ui/CompanyAvatar';
import { useTC } from '../lib/tc';
import { useToast } from '../lib/toast';
import { type CompassMatch } from '../types';
import { cn, formatRelative } from '../lib/utils';

const SOURCE_SYSTEMS = [
  'GREENHOUSE',
  'LEVER',
  'ASHBY',
  'SMARTRECRUITERS',
  'WORKABLE',
  'RECRUITEE',
  'PINPOINT',
  'BREEZY',
  'WORKDAY',
  'ICIMS',
  'JOBVITE',
  'JAZZHR',
  'INDEED',
] as const;

const SLUG_PLACEHOLDERS: Record<string, string> = {
  GREENHOUSE: 'databricks',
  LEVER: 'palantir',
  ASHBY: 'openai',
  SMARTRECRUITERS: 'Visa',
  WORKABLE: 'raycast',
  RECRUITEE: 'supabase',
  PINPOINT: 'monzo',
  BREEZY: 'webflow',
  WORKDAY: 'nvidia.wd5/NVIDIAExternalCareerSite',
  ICIMS: 'jobs-hyland',
  JOBVITE: 'optimizely',
  JAZZHR: 'fusionauth',
  INDEED: 'Software Engineer|Seattle, WA',
};

function ScorePill({ score }: { score: number }) {
  const tc = useTC();
  const cls = score >= 85 ? tc.scoreHigh : score >= 70 ? tc.scoreMid : tc.scoreLow;
  return (
    <span className={cn('inline-flex items-center text-[11px] px-2 py-0.5 rounded-full font-bold font-mono-num border flex-shrink-0', cls)}>
      {score}%
    </span>
  );
}

// ── Match card ────────────────────────────────────────────────────────────────

function MatchCard({
  match,
  onSelect,
  onQueue,
  queued,
  applied,
}: {
  match: CompassMatch;
  onSelect: () => void;
  onQueue: () => void;
  queued: boolean;
  applied: boolean;
}) {
  const tc = useTC();
  const isRemote = /remote/i.test(match.locationText ?? '');

  return (
    <div onClick={onSelect} className={cn('group cursor-pointer', tc.jobCard)}>
      {/* Header */}
      <div className="flex items-start gap-3">
        <CompanyAvatar name={match.companyName} size={38} />
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className={cn('text-[13px] font-semibold leading-snug line-clamp-2', tc.t1)}>
              {match.jobTitle}
            </h3>
            <ScorePill score={match.matchScore} />
          </div>
          <p className={cn('text-xs font-medium mt-0.5 truncate', tc.purple)}>
            {match.companyName}
          </p>
        </div>
      </div>

      {/* Location & Department tags */}
      <div className="flex flex-wrap gap-1.5">
        {match.locationText && (
          <span className={cn('inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-medium border max-w-full truncate', tc.locationTag)}>
            <MapPin size={9} className="flex-shrink-0 opacity-70" />
            <span className="truncate">{match.locationText}</span>
          </span>
        )}
        {isRemote && (
          <span
            className={cn(
              'inline-flex items-center text-[10px] px-2 py-0.5 rounded-full font-semibold border',
              tc.d ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25' : 'bg-cyan-50 text-cyan-700 border-cyan-200',
            )}
          >
            Remote
          </span>
        )}
        {match.departmentName && (
          <span className={cn('inline-flex items-center text-[10px] px-2 py-0.5 rounded-full font-medium border truncate max-w-[140px]', tc.locationTag)}>
            {match.departmentName}
          </span>
        )}
      </div>

      {/* Match Score Breakdown */}
      <div
        className={cn(
          'grid grid-cols-3 gap-1.5 rounded-xl px-2.5 py-2 border text-[10px]',
          tc.d ? 'bg-white/[0.025] border-white/[0.06]' : 'bg-slate-50/80 border-slate-100',
        )}
      >
        {[
          { label: 'Title', val: match.titleScore, max: 50 },
          { label: 'Location', val: match.locationScore, max: 30 },
          { label: 'Level', val: match.seniorityScore, max: 20 },
        ].map(({ label, val, max }) => (
          <div key={label} className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className={tc.t5}>{label}</span>
              <span className={cn('font-mono-num font-semibold', tc.t2)}>
                {val}/{max}
              </span>
            </div>
            <div className={cn('h-1 rounded-full overflow-hidden', tc.d ? 'bg-white/[0.08]' : 'bg-slate-200')}>
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-400"
                style={{ width: `${Math.min(100, Math.round((val / max) * 100))}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Footer */}
      <div className={cn('flex gap-2 mt-auto pt-2.5 border-t', tc.d ? 'border-white/[0.06]' : 'border-slate-100')}>
        <a
          href={match.applyUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'flex-1 flex items-center justify-center gap-1.5 text-xs font-medium rounded-xl px-3 py-2 transition-all border',
            tc.d
              ? 'text-slate-300 bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08]'
              : 'text-slate-600 bg-slate-50 hover:bg-slate-100 border-slate-200',
          )}
        >
          <ExternalLink size={11} /> Open
        </a>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onQueue();
          }}
          disabled={queued || applied}
          className={cn(
            'flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl px-3 py-2 transition-all border',
            applied
              ? tc.d
                ? 'text-emerald-300 border-emerald-500/25 bg-emerald-500/15 cursor-default'
                : 'text-emerald-700 border-emerald-200 bg-emerald-50 cursor-default'
              : queued
                ? tc.d
                  ? 'text-teal-300 border-teal-500/25 bg-teal-500/15 cursor-default'
                  : 'text-teal-700 border-teal-200 bg-teal-50 cursor-default'
                : 'text-white bg-teal-600 hover:bg-teal-500 border-teal-500 cursor-pointer shadow-xs',
          )}
        >
          {applied ? <CheckCircle2 size={11} /> : <Zap size={11} />}
          {applied ? 'Applied' : queued ? 'Queued' : 'Queue'}
        </button>
      </div>
    </div>
  );
}

// ── Jobs page ─────────────────────────────────────────────────────────────────

export function Jobs() {
  const tc = useTC();
  const toast = useToast();
  const { data: profiles, isLoading: profilesLoading } = useProfiles();
  const profileId = profiles?.[0]?.candidateProfileId ?? '';

  const { data: boards = [] } = useBoards();
  const { data: matchesResult, isLoading: matchesLoading } = useMatches(profileId);
  const { data: queue = [] } = useVigilQueue();
  const { data: entries = [] } = useLedgerEntries(profileId || undefined);
  const refreshAll = useRefreshAllBoards();
  const refreshBoard = useRefreshBoard();
  const createBoard = useCreateBoard();
  const enqueueJob = useEnqueueJob();

  const [search, setSearch] = useState('');
  const [minScore, setMinScore] = useState(0);
  const [remoteOnly, setRemoteOnly] = useState(false);
  const [hideHandled, setHideHandled] = useState(false);
  const [sortBy, setSortBy] = useState<'score' | 'company'>('score');
  const [selectedMatch, setSelectedMatch] = useState<CompassMatch | null>(null);
  const [showManageBoards, setShowManageBoards] = useState(false);
  const [boardForm, setBoardForm] = useState({
    companyName: '',
    boardUrl: '',
    boardSlug: '',
    sourceSystem: 'GREENHOUSE',
  });

  const queuedIds = useMemo(() => new Set(queue.map((q) => q.jobListingId)), [queue]);
  const appliedIds = useMemo(() => new Set(entries.map((e) => e.jobListingId)), [entries]);

  const matches = matchesResult?.matches ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return matches
      .filter((m) => {
        if (q && ![m.jobTitle, m.companyName, m.locationText ?? '', m.departmentName ?? ''].join(' ').toLowerCase().includes(q)) {
          return false;
        }
        if (m.matchScore < minScore) return false;
        if (remoteOnly && !/remote/i.test(m.locationText ?? '')) return false;
        if (hideHandled && (queuedIds.has(m.jobListingId) || appliedIds.has(m.jobListingId))) return false;
        return true;
      })
      .sort((a, b) =>
        sortBy === 'company'
          ? a.companyName.localeCompare(b.companyName) || b.matchScore - a.matchScore
          : b.matchScore - a.matchScore,
      );
  }, [matches, search, minScore, remoteOnly, hideHandled, sortBy, queuedIds, appliedIds]);

  const queueableTop = useMemo(
    () => filtered.filter((m) => !queuedIds.has(m.jobListingId) && !appliedIds.has(m.jobListingId)).slice(0, 10),
    [filtered, queuedIds, appliedIds],
  );

  const isLoading = profilesLoading || matchesLoading;

  const handleQueue = (match: CompassMatch) => {
    if (!profileId) return;
    enqueueJob.mutate(
      {
        candidateProfileId: profileId,
        jobListingId: match.jobListingId,
        companyName: match.companyName,
        jobTitle: match.jobTitle,
        applyUrl: match.applyUrl,
        fitScore: match.matchScore,
      },
      {
        onSuccess: () => toast({ message: `Queued ${match.companyName} — ${match.jobTitle}`, variant: 'success' }),
      },
    );
  };

  const handleQueueTop = () => {
    if (!profileId || queueableTop.length === 0) return;
    queueableTop.forEach((m) => {
      enqueueJob.mutate({
        candidateProfileId: profileId,
        jobListingId: m.jobListingId,
        companyName: m.companyName,
        jobTitle: m.jobTitle,
        applyUrl: m.applyUrl,
        fitScore: m.matchScore,
      });
    });
    toast({ message: `Queued top ${queueableTop.length} matched jobs`, variant: 'success' });
  };

  return (
    <div className="lg:ml-60 p-4 sm:p-6 xl:p-8">
      <TopBar
        title="Jobs"
        subtitle={`${matchesResult?.totalPassed ?? 0} matched openings · ${matchesResult?.totalJobsScanned ?? 0} scanned across ${boards.length} boards`}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowManageBoards(true)}>
              <Settings2 size={13} /> Boards ({boards.length})
            </Button>
            <Button
              variant="secondary"
              size="sm"
              loading={refreshAll.isPending}
              onClick={() =>
                refreshAll.mutate(undefined, {
                  onSuccess: (r) =>
                    toast({
                      message: `Scouted ${r.boardsProcessed} boards · ${r.totalDiscovered} new jobs`,
                      variant: 'success',
                    }),
                })
              }
            >
              <RefreshCw size={13} className={refreshAll.isPending ? 'animate-spin' : ''} />
              {refreshAll.isPending ? 'Scouting…' : 'Scout All'}
            </Button>
            {queueableTop.length > 0 && (
              <Button size="sm" onClick={handleQueueTop}>
                <Sparkles size={13} /> Queue Top {queueableTop.length}
              </Button>
            )}
          </>
        }
      />

      {/* Controls row */}
      <div className={cn('flex flex-wrap items-center gap-3 mb-5 p-3 rounded-2xl', tc.card)}>
        {/* Search */}
        <div className="relative flex-1 min-w-[200px]">
          <Search size={14} className={cn('absolute left-3 top-1/2 -translate-y-1/2', tc.t4)} />
          <input
            className={cn(tc.searchInput, 'pl-9')}
            placeholder="Search roles, companies, locations, departments…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button onClick={() => setSearch('')} className={cn('absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer', tc.t4)}>
              <X size={12} />
            </button>
          )}
        </div>

        {/* Score filter */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {[0, 70, 80, 90].map((s) => (
            <button
              key={s}
              onClick={() => setMinScore(s)}
              className={cn(
                'px-2.5 py-1.5 rounded-xl text-xs border transition-all cursor-pointer font-mono-num',
                minScore === s ? tc.filterActive : tc.filterInactive,
              )}
            >
              {s === 0 ? 'All' : `${s}%+`}
            </button>
          ))}
        </div>

        {/* Quick toggles */}
        <button
          onClick={() => setRemoteOnly((v) => !v)}
          className={cn(
            'px-2.5 py-1.5 rounded-xl text-xs border transition-all cursor-pointer',
            remoteOnly ? tc.filterActive : tc.filterInactive,
          )}
        >
          Remote
        </button>

        <button
          onClick={() => setHideHandled((v) => !v)}
          className={cn(
            'px-2.5 py-1.5 rounded-xl text-xs border transition-all cursor-pointer',
            hideHandled ? tc.filterActive : tc.filterInactive,
          )}
        >
          New Only
        </button>

        {/* Sort */}
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'score' | 'company')}
          className={cn(
            'px-2.5 py-1.5 rounded-xl text-xs border outline-none cursor-pointer',
            tc.d
              ? 'bg-white/[0.04] border-white/[0.09] text-slate-200'
              : 'bg-white border-slate-200 text-slate-700',
          )}
        >
          <option value="score">Sort: Best Match</option>
          <option value="company">Sort: Company A–Z</option>
        </select>
      </div>

      {/* Results count */}
      {!isLoading && (
        <div className="flex items-center gap-2 mb-4">
          <span className={cn('text-xs font-medium', tc.t4)}>
            Showing <strong className={cn('font-mono-num', tc.t1)}>{filtered.length}</strong> job{filtered.length === 1 ? '' : 's'}
          </span>
          {(search || minScore > 0 || remoteOnly || hideHandled) && (
            <button
              onClick={() => {
                setSearch('');
                setMinScore(0);
                setRemoteOnly(false);
                setHideHandled(false);
              }}
              className={cn('text-xs underline cursor-pointer ml-1', tc.link)}
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* Card grid */}
      {isLoading ? (
        <LoadingSpinner />
      ) : !profileId ? (
        <EmptyState
          icon={Database}
          title="Set up your profile first"
          body="Zapply matches jobs against your profile to show relevant openings with a transparent fit score."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matches found"
          body={
            search || minScore > 0 || remoteOnly || hideHandled
              ? 'Try relaxing your active filters.'
              : 'Add job boards and click Scout All to discover openings.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {filtered.map((match) => (
            <MatchCard
              key={match.jobListingId}
              match={match}
              onSelect={() => setSelectedMatch(match)}
              onQueue={() => handleQueue(match)}
              queued={queuedIds.has(match.jobListingId)}
              applied={appliedIds.has(match.jobListingId)}
            />
          ))}
        </div>
      )}

      {selectedMatch && (
        <JobDetailModal
          match={selectedMatch}
          profileId={profileId}
          queued={queuedIds.has(selectedMatch.jobListingId)}
          applied={appliedIds.has(selectedMatch.jobListingId)}
          onQueue={() => handleQueue(selectedMatch)}
          onClose={() => setSelectedMatch(null)}
        />
      )}

      {/* Manage Boards modal */}
      <Modal open={showManageBoards} onClose={() => setShowManageBoards(false)} title="Job Boards" size="lg">
        <div className="space-y-4">
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {boards.length === 0 ? (
              <p className={cn('text-sm text-center py-6', tc.t4)}>No boards configured yet.</p>
            ) : (
              boards.map((board) => (
                <div
                  key={board.boardId}
                  className={cn(
                    'flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border',
                    tc.d ? 'bg-white/[0.03] border-white/[0.07]' : 'bg-slate-50 border-slate-200/70',
                  )}
                >
                  <CompanyAvatar name={board.companyName} size={30} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className={cn('text-sm font-semibold truncate', tc.t1)}>{board.companyName}</p>
                      <Badge variant="default" className="text-[9px] px-1.5 py-0">
                        {board.sourceSystem}
                      </Badge>
                    </div>
                    <p className={cn('text-[11px] truncate mt-0.5', tc.t4)}>
                      <span className="font-mono-num">{board.totalJobsSeen}</span> jobs · synced {formatRelative(board.lastRefreshedAtUtc)}
                    </p>
                  </div>
                  <button
                    onClick={() => refreshBoard.mutate(board.boardId)}
                    title="Refresh board"
                    className={cn(
                      'p-1.5 rounded-lg transition-all cursor-pointer',
                      tc.d ? 'text-slate-400 hover:text-teal-300 hover:bg-teal-500/10' : 'text-slate-500 hover:text-teal-600 hover:bg-teal-50',
                    )}
                  >
                    <RefreshCw size={13} className={refreshBoard.isPending ? 'animate-spin' : ''} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className={cn('border-t pt-4', tc.d ? 'border-white/[0.08]' : 'border-slate-100')}>
            <p className={cn('text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-1.5', tc.t4)}>
              <Layers size={12} /> Add New Board
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Company Name"
                value={boardForm.companyName}
                onChange={(e) => setBoardForm((p) => ({ ...p, companyName: e.target.value }))}
                placeholder="Databricks"
              />
              <Input
                label="Board Slug"
                value={boardForm.boardSlug}
                onChange={(e) => setBoardForm((p) => ({ ...p, boardSlug: e.target.value }))}
                placeholder={SLUG_PLACEHOLDERS[boardForm.sourceSystem] ?? 'databricks'}
              />
              <div className="sm:col-span-2">
                <Input
                  label="Board URL"
                  value={boardForm.boardUrl}
                  onChange={(e) => setBoardForm((p) => ({ ...p, boardUrl: e.target.value }))}
                  placeholder="https://boards.greenhouse.io/databricks"
                />
              </div>
              <div className="sm:col-span-2">
                <label className={cn('text-xs font-medium uppercase tracking-wide mb-1.5 block', tc.t4)}>
                  ATS Provider
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {SOURCE_SYSTEMS.map((src) => (
                    <button
                      key={src}
                      onClick={() => setBoardForm((p) => ({ ...p, sourceSystem: src }))}
                      className={cn(
                        'px-3 py-1.5 rounded-xl text-xs border transition-all cursor-pointer',
                        boardForm.sourceSystem === src ? tc.filterActive : tc.filterInactive,
                      )}
                    >
                      {src}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setShowManageBoards(false)}>
              Close
            </Button>
            <Button
              size="sm"
              loading={createBoard.isPending}
              disabled={!boardForm.companyName.trim() || !boardForm.boardSlug.trim()}
              onClick={() =>
                createBoard.mutate(boardForm, {
                  onSuccess: () => {
                    setBoardForm({ companyName: '', boardUrl: '', boardSlug: '', sourceSystem: 'GREENHOUSE' });
                    toast({ message: 'Added job board', variant: 'success' });
                  },
                })
              }
            >
              <Plus size={12} /> Add Board
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function JobDetailModal({
  match,
  profileId,
  queued,
  applied,
  onQueue,
  onClose,
}: {
  match: CompassMatch;
  profileId: string;
  queued: boolean;
  applied: boolean;
  onQueue: () => void;
  onClose: () => void;
}) {
  const tc = useTC();
  const toast = useToast();
  const { data: jobDetail, isLoading: detailLoading } = useJobDetail(match.jobListingId);
  const { data: pay, isLoading: payLoading } = useJobPay(match.jobListingId);
  const atsMatch = useResumeAtsMatch(profileId);
  const assistedFill = useStartAssistedFill();

  useEffect(() => {
    atsMatch.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.jobListingId]);

  const plainDescription = useMemo(() => {
    const raw = jobDetail?.descriptionText ?? '';
    return raw
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\s+/g, ' ')
      .trim();
  }, [jobDetail?.descriptionText]);

  const handleRunAtsCheck = () => {
    if (!profileId || !plainDescription) return;
    atsMatch.mutate({ jobTitle: match.jobTitle, descriptionText: plainDescription });
  };

  const handleAssistedFill = () => {
    if (!profileId) return;
    assistedFill.mutate(
      { candidateProfileId: profileId, jobListingId: match.jobListingId },
      {
        onSuccess: () => toast({ message: 'Assisted Fill started — stops before final submit so you stay in control', variant: 'success' }),
        onError: (err) => toast({ message: err instanceof Error ? err.message : 'Failed to start Assisted Fill', variant: 'error' }),
      },
    );
  };

  return (
    <Modal open onClose={onClose} title={match.jobTitle} size="lg">
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CompanyAvatar name={match.companyName} size={42} />
            <div className="min-w-0">
              <p className={cn('text-sm font-semibold truncate', tc.t1)}>{match.companyName}</p>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                {match.locationText && (
                  <span className={cn('text-xs flex items-center gap-1', tc.t4)}>
                    <MapPin size={11} /> {match.locationText}
                  </span>
                )}
                {jobDetail?.sourceSystem && <Badge variant="default">{jobDetail.sourceSystem}</Badge>}
                {match.roleFamily && <Badge variant="cyan">{match.roleFamily}</Badge>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {payLoading ? (
              <Badge variant="default">Loading pay...</Badge>
            ) : pay?.status === 'ok' && pay.totalCompensationUsd ? (
              <Badge variant="success">
                <DollarSign size={11} /> ~${Math.round(pay.totalCompensationUsd / 1000)}k TC ({pay.levelName || 'Levels.fyi'})
              </Badge>
            ) : (
              <Badge variant="default">
                <DollarSign size={11} /> {jobDetail?.compensationText || 'Levels.fyi unavailable'}
              </Badge>
            )}
            <Badge variant="success">{match.matchScore}% Fit</Badge>
          </div>
        </div>

        {/* Role-Shape Breakdown */}
        <div className={cn('rounded-xl p-3 border space-y-2', tc.d ? 'bg-white/[0.025] border-white/[0.07]' : 'bg-slate-50 border-slate-200/80')}>
          <div className="flex flex-wrap gap-3 text-xs">
            <span>Title: <strong className={tc.t1}>{match.titleScore}</strong></span>
            <span>Location: <strong className={tc.t1}>{match.locationScore}</strong></span>
            <span>Seniority: <strong className={tc.t1}>{match.seniorityScore}</strong></span>
            {match.roleAffinityScore !== undefined && (
              <span>Role Affinity: <strong className={tc.t1}>{match.roleAffinityScore}</strong></span>
            )}
            {match.skillCoverageScore !== undefined && (
              <span>Skill Coverage: <strong className={tc.t1}>{match.skillCoverageScore}</strong></span>
            )}
          </div>
          {(match.matchedSkills?.length || match.missingSkills?.length) && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {(match.matchedSkills ?? []).slice(0, 8).map((s) => (
                <Badge key={s} variant="success">{s}</Badge>
              ))}
              {(match.missingSkills ?? []).slice(0, 5).map((s) => (
                <Badge key={s} variant="default">{s}</Badge>
              ))}
            </div>
          )}
        </div>

        {/* On-demand ATS Resume Match */}
        <div className={cn('rounded-xl p-3 border', tc.d ? 'bg-white/[0.025] border-white/[0.07]' : 'bg-slate-50 border-slate-200/80')}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 size={14} className={tc.d ? 'text-teal-400' : 'text-teal-600'} />
              <span className={cn('text-xs font-semibold', tc.t1)}>ATS Resume Keyword Check</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              loading={atsMatch.isPending}
              disabled={!plainDescription || !profileId}
              onClick={handleRunAtsCheck}
            >
              Run Check
            </Button>
          </div>
          {atsMatch.data && (
            <div className="mt-2.5 space-y-2 text-xs">
              <p className={tc.t2}>
                Keyword Match: <strong>{atsMatch.data.score}%</strong> ({atsMatch.data.matchedTerms.length}/{atsMatch.data.totalRequiredTerms} terms)
              </p>
              <div className="flex flex-wrap gap-1">
                {atsMatch.data.matchedTerms.slice(0, 10).map((t) => (
                  <Badge key={t} variant="success">{t}</Badge>
                ))}
                {atsMatch.data.missingTerms.slice(0, 8).map((t) => (
                  <Badge key={t} variant="warning">missing: {t}</Badge>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Description preview */}
        <div>
          <p className={cn('text-xs font-semibold uppercase tracking-wider mb-1.5', tc.t4)}>Description</p>
          <div className={cn('rounded-xl p-3 border max-h-52 overflow-y-auto text-xs leading-relaxed', tc.t3, tc.d ? 'bg-white/[0.02] border-white/[0.07]' : 'bg-white border-slate-200')}>
            {detailLoading ? 'Loading job description...' : plainDescription || 'No description provided by board.'}
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <a
            href={match.applyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              'inline-flex items-center gap-1.5 text-xs font-medium rounded-xl px-3.5 py-2 border transition-all',
              tc.d ? 'text-slate-200 border-white/10 hover:bg-white/[0.06]' : 'text-slate-700 border-slate-200 hover:bg-slate-50',
            )}
          >
            <ExternalLink size={12} /> Open Posting
          </a>
          <Button
            variant="secondary"
            size="sm"
            loading={assistedFill.isPending}
            disabled={applied}
            onClick={handleAssistedFill}
          >
            <Play size={12} /> Assisted Fill
          </Button>
          <Button
            size="sm"
            disabled={queued || applied}
            onClick={onQueue}
          >
            {applied ? <CheckCircle2 size={12} /> : <Zap size={12} />}
            {applied ? 'Applied' : queued ? 'Queued' : 'Queue'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
