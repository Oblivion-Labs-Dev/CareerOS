import { useState, useEffect, useRef } from 'react';
import {
  ArrowRight,
  Ban,
  Bot,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  Filter,
  LayoutGrid,
  Mail,
  Menu,
  Moon,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  ShieldOff,
  Sparkles,
  Square,
  Sun,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  useAnswerQuestionGroup,
  useAutopilotStatus,
  useClearQueue,
  useClearScout,
  useDeferredJobs,
  useDeleteDeferredJob,
  useDeleteLedgerEntry,
  useDeleteListing,
  useDeleteQueueItem,
  useEnqueueJob,
  useLedgerEntries,
  useMatches,
  usePauseAutopilot,
  usePendingQuestions,
  useProfiles,
  useRefreshAllBoards,
  useResumeAutopilot,
  useRunEmailSync,
  useStopAutopilot,
  useTriggerDailyCampaign,
  useVigilQueue,
  useUpdateStage,
  useVigilSettings,
} from '../api/hooks';
import { useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { useProfileDrawer, useSidebar } from '../components/layout/Sidebar';
import { Button } from '../components/ui/Button';
import { CompanyAvatar } from '../components/ui/CompanyAvatar';
import { useTheme } from '../lib/theme';
import { useToast } from '../lib/toast';
import { celebrate } from '../lib/confetti';
import {
  type BoardCard,
  type ColumnId,
  COLUMN_LABEL,
  deferredToCard,
  entryToCard,
  isSeniorRole,
  matchToCard,
  queueItemToCard,
  resolveDrop,
} from '../lib/board';
import {
  ApplicationLifecycleStage,
  AutopilotState,
  DeferredReason,
  VigilQueueItemStatus,
  type ApplicationTrackerEntry,
  type CompassMatch,
  type DeferredJob,
  type QuestionGroup,
  type VigilQueueItem,
} from '../types';
import { cn, formatRelative } from '../lib/utils';

type MatchFilter = 'all' | 'high' | 'medium' | 'low';

// ── Unblock Queue Banner (Answer Once, Unblock Many) ──────────────────────────

function UnblockQuestionsBanner({
  groups,
  profileId,
}: {
  groups: QuestionGroup[];
  profileId: string;
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const toast = useToast();
  const answerGroup = useAnswerQuestionGroup();
  const [expanded, setExpanded] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  if (groups.length === 0) return null;

  const totalBlockedJobs = new Set(groups.flatMap((g) => g.jobListingIds)).size;
  const topGroups = expanded ? groups : groups.slice(0, 2);

  const handleSave = (g: QuestionGroup) => {
    const text = (drafts[g.question] ?? '').trim();
    if (!text || !profileId) return;
    answerGroup.mutate(
      {
        candidateProfileId: profileId,
        questionLabel: g.question,
        answerText: text,
        jobListingIds: g.jobListingIds,
      },
      {
        onSuccess: (res) => {
          setDrafts((prev) => {
            const next = { ...prev };
            delete next[g.question];
            return next;
          });
          toast({
            message: `Saved to Answer Vault & requeued ${res.requeued} job${res.requeued === 1 ? '' : 's'}`,
            variant: 'success',
          });
        },
      },
    );
  };

  return (
    <div
      className={cn(
        'mb-5 rounded-2xl overflow-hidden border transition-all',
        isDark
          ? 'bg-gradient-to-r from-amber-500/[0.08] via-orange-500/[0.05] to-indigo-500/[0.06] border-amber-500/25'
          : 'bg-gradient-to-r from-amber-50/90 via-orange-50/60 to-indigo-50/50 border-amber-200/90 shadow-xs',
      )}
    >
      <div className="flex items-center gap-3 px-4 py-3 flex-wrap">
        <div
          className={cn(
            'w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0',
            isDark ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-100 text-amber-700',
          )}
        >
          <Sparkles size={15} />
        </div>
        <div className="flex-1 min-w-0">
          <p className={cn('text-xs font-bold', isDark ? 'text-amber-200' : 'text-amber-900')}>
            Answer once, unblock {totalBlockedJobs} stalled application{totalBlockedJobs === 1 ? '' : 's'}
          </p>
          <p className={cn('text-[11px]', isDark ? 'text-slate-400' : 'text-slate-600')}>
            {groups.length} recurring screening question{groups.length === 1 ? '' : 's'} waiting for an answer
          </p>
        </div>
        {groups.length > 2 && (
          <button
            onClick={() => setExpanded((v) => !v)}
            className={cn(
              'text-xs font-semibold px-2.5 py-1 rounded-lg cursor-pointer transition-colors',
              isDark ? 'text-amber-300 hover:bg-amber-500/15' : 'text-amber-700 hover:bg-amber-100',
            )}
          >
            {expanded ? 'Show fewer' : `Show all ${groups.length}`}
          </button>
        )}
      </div>

      <div className="px-4 pb-3.5 space-y-2">
        {topGroups.map((g) => (
          <div
            key={g.question}
            className={cn(
              'flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 rounded-xl border',
              isDark ? 'bg-[#0d1020]/80 border-white/[0.08]' : 'bg-white/90 border-amber-200/70',
            )}
          >
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className={cn('text-xs font-semibold leading-snug', isDark ? 'text-slate-100' : 'text-slate-800')}>
                  {g.question}
                </p>
                {g.fieldType && (
                  <span
                    className={cn(
                      'text-[9px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded border',
                      isDark ? 'bg-white/[0.04] border-white/[0.08] text-slate-400' : 'bg-slate-100 border-slate-200 text-slate-500',
                    )}
                  >
                    {g.fieldType}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                <p className={cn('text-[10px]', isDark ? 'text-slate-400' : 'text-slate-500')}>
                  Asked by <strong className="font-mono-num">{g.jobCount}</strong> job{g.jobCount === 1 ? '' : 's'}
                  {g.unblocksAlone > 0 && (
                    <span className={cn('ml-1.5 font-semibold', isDark ? 'text-emerald-400' : 'text-emerald-600')}>
                      · unblocks {g.unblocksAlone} immediately
                    </span>
                  )}
                </p>
                {g.jobs && g.jobs.length > 0
                  ? g.jobs.map((job) => (
                      <a
                        key={job.jobListingId}
                        href={job.applyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Open ${job.companyName} — ${job.jobTitle} form`}
                        className={cn(
                          'inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md transition-colors',
                          isDark
                            ? 'bg-white/[0.06] text-slate-300 hover:bg-amber-500/15 hover:text-amber-200'
                            : 'bg-amber-100/80 text-amber-800 hover:bg-amber-200/80',
                        )}
                      >
                        <span>
                          {job.companyName} — {job.jobTitle}
                        </span>
                        <ExternalLink size={10} />
                      </a>
                    ))
                  : g.companies?.map((company) => (
                      <span
                        key={company}
                        className={cn(
                          'text-[10px] font-medium px-1.5 py-0.5 rounded-md',
                          isDark ? 'bg-white/[0.06] text-slate-300' : 'bg-amber-100/80 text-amber-800',
                        )}
                      >
                        {company}
                      </span>
                    ))}
              </div>
              {g.options && g.options.length > 0 && (
                g.options.length <= 12 ? (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {g.options.map((opt) => {
                      const selected = (drafts[g.question] ?? '') === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setDrafts((p) => ({ ...p, [g.question]: opt }))}
                          className={cn(
                            'text-[11px] px-2 py-0.5 rounded-md border transition-colors cursor-pointer',
                            selected
                              ? 'bg-indigo-600 border-indigo-500 text-white'
                              : isDark
                                ? 'bg-white/[0.04] border-white/[0.1] text-slate-300 hover:border-amber-400/50'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-amber-400',
                          )}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <select
                    value={drafts[g.question] ?? ''}
                    onChange={(e) => setDrafts((p) => ({ ...p, [g.question]: e.target.value }))}
                    className={cn(
                      'mt-2 text-xs rounded-lg px-2 py-1 border outline-none max-w-full',
                      isDark
                        ? 'bg-white/[0.05] border-white/[0.1] text-slate-100'
                        : 'bg-slate-50 border-slate-200 text-slate-800',
                    )}
                  >
                    <option value="">Choose an option ({g.options.length})…</option>
                    {g.options.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                )
              )}
            </div>
            <div className="flex items-center gap-2 sm:w-80">
              <input
                type="text"
                value={drafts[g.question] ?? ''}
                onChange={(e) => setDrafts((p) => ({ ...p, [g.question]: e.target.value }))}
                onKeyDown={(e) => { if (e.key === 'Enter') handleSave(g); }}
                placeholder="Your standing answer…"
                className={cn(
                  'flex-1 text-xs rounded-lg px-2.5 py-1.5 outline-none border transition-all',
                  isDark
                    ? 'bg-white/[0.05] border-white/[0.1] text-slate-100 placeholder:text-slate-500 focus:border-amber-400/50'
                    : 'bg-slate-50 border-slate-200 text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-amber-400',
                )}
              />
              <button
                onClick={() => handleSave(g)}
                disabled={!(drafts[g.question] ?? '').trim() || answerGroup.isPending}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer disabled:opacity-40 whitespace-nowrap',
                  'bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs',
                )}
              >
                Save &amp; Retry
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Dashboard header ──────────────────────────────────────────────────────────

function DashboardHeader({
  firstName,
  onSyncInbox,
  syncPending,
}: {
  firstName?: string;
  onSyncInbox: () => void;
  syncPending: boolean;
}) {
  const { toggle } = useSidebar();
  const { toggle: openProfile } = useProfileDrawer();
  const { theme, toggleTheme } = useTheme();
  const { data: profiles } = useProfiles();
  const isDark = theme === 'dark';
  const profile = profiles?.[0];
  const initials = profile ? `${profile.firstName[0]}${profile.lastName[0]}`.toUpperCase() : null;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="flex items-start justify-between gap-4 mb-6">
      <div className="flex items-start gap-3">
        <button
          onClick={toggle}
          className={cn(
            'lg:hidden mt-1 p-2 rounded-[14px] transition-colors cursor-pointer flex-shrink-0',
            isDark ? 'clay-btn-dark text-slate-300' : 'clay-btn-light text-slate-600',
          )}
        >
          <Menu size={18} />
        </button>
        <div>
          <h1 className={cn('text-2xl sm:text-[26px] font-extrabold font-display tracking-tight', isDark ? 'text-white' : 'text-slate-900')}>
            {greeting}
            {firstName && <>, <span className="gradient-text">{firstName}</span></>}
          </h1>
          <p className={cn('text-sm mt-0.5', isDark ? 'text-slate-400' : 'text-slate-500')}>
            Your 2.5D job search studio — autopilot, inbox sync, and live pipeline in one place.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2.5 flex-shrink-0">
        <Button variant="secondary" size="sm" loading={syncPending} onClick={onSyncInbox}>
          <Mail size={13} /> {syncPending ? 'Syncing…' : 'Sync Inbox'}
        </Button>
        <button
          onClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            toggleTheme(r.left + r.width / 2, r.top + r.height / 2);
          }}
          className={cn(
            'w-10 h-10 rounded-[14px] flex items-center justify-center transition-all cursor-pointer',
            isDark ? 'clay-btn-dark text-amber-300' : 'clay-btn-light text-indigo-600',
          )}
        >
          {isDark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <button
          onClick={openProfile}
          className="w-10 h-10 rounded-[14px] flex items-center justify-center transition-all cursor-pointer clay-btn-primary"
        >
          {initials
            ? <span className="text-[11px] font-bold text-white">{initials}</span>
            : <User size={15} className="text-white/90" />
          }
        </button>
      </div>
    </div>
  );
}

// ── Autopilot Status Card ─────────────────────────────────────────────────────

function AutopilotStatusCard({
  autopilot, profileId, isRunning, isPaused, isActive,
  applyingActiveItem,
  discoveredCount, queueCount, cappedCount, submittedCount, jobsScanned,
  onStart, onPause, onResume, onStop, startPending,
}: {
  autopilot: ReturnType<typeof useAutopilotStatus>['data'];
  profileId: string;
  isRunning: boolean; isPaused: boolean; isActive: boolean;
  applyingActiveItem: VigilQueueItem | null;
  discoveredCount: number; queueCount: number; cappedCount: number; submittedCount: number; jobsScanned: number;
  onStart: () => void; onPause: () => void; onResume: () => void; onStop: () => void;
  startPending: boolean;
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const applied  = autopilot?.successCount ?? 0;
  const failed   = autopilot?.failCount ?? 0;
  const skipped  = autopilot?.skippedCount ?? 0;
  const lastActivity = autopilot?.lastActivityAtUtc ?? null;

  const campaign = autopilot?.dailyCampaign;
  const statusLabel =
    campaign?.phase === 'SCOUTING'
      ? 'Scouting'
      : campaign?.phase === 'SYNCING'
        ? 'Syncing Gmail'
        : isRunning
          ? 'Applying'
          : isPaused
            ? 'Paused'
            : campaign?.phase === 'OFFER_RECEIVED'
              ? 'Offer Received'
              : campaign?.doneForToday
                ? 'Done for Today'
                : campaign?.phase === 'WAITING'
                  ? `Next ${campaign.dailyRunHour}:00 AM`
                  : 'Idle';
  const statusCls =
    campaign?.phase === 'SCOUTING'
      ? isDark ? 'text-cyan-300 border-cyan-500/40 bg-cyan-500/10' : 'text-cyan-700 border-cyan-300 bg-cyan-50'
      : campaign?.phase === 'SYNCING'
        ? isDark ? 'text-indigo-300 border-indigo-500/40 bg-indigo-500/10' : 'text-indigo-700 border-indigo-300 bg-indigo-50'
        : isRunning
          ? isDark ? 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10' : 'text-emerald-700 border-emerald-300 bg-emerald-50'
          : isPaused
            ? isDark ? 'text-amber-400 border-amber-500/40 bg-amber-500/10' : 'text-amber-700 border-amber-300 bg-amber-50'
            : campaign?.doneForToday || campaign?.phase === 'OFFER_RECEIVED'
              ? isDark ? 'text-emerald-300 border-emerald-500/35 bg-emerald-500/10' : 'text-emerald-700 border-emerald-300 bg-emerald-50'
              : campaign?.phase === 'WAITING'
                ? isDark ? 'text-violet-300 border-violet-500/35 bg-violet-500/10' : 'text-violet-700 border-violet-300 bg-violet-50'
                : isDark ? 'text-slate-400 border-white/15 bg-white/5' : 'text-slate-500 border-slate-200 bg-slate-50';

  const pipelineStats = [
    { label: 'Discovered', value: discoveredCount, color: isDark ? 'text-indigo-400'  : 'text-violet-700'  },
    { label: 'Queued',     value: queueCount,      color: isDark ? 'text-amber-400'   : 'text-amber-600'   },
    { label: 'Cap Wait',   value: cappedCount,     color: isDark ? 'text-orange-400'  : 'text-orange-600'  },
    { label: 'Submitted',  value: submittedCount,  color: isDark ? 'text-emerald-400' : 'text-emerald-700' },
  ];

  const todayApplied = campaign?.todayApplied ?? applied;
  const totalPool = todayApplied + discoveredCount;
  const progressPct = totalPool > 0 ? Math.min(100, (todayApplied / totalPool) * 100) : 0;

  return (
    <div
      className={cn(
        'relative overflow-hidden flex flex-col flex-1',
        isDark ? 'clay-panel-dark' : 'clay-panel',
      )}
    >
      <div className="relative flex flex-col flex-1 p-5 gap-3.5">
        {/* Header: 2.5D clay pilot mascot + title + status pill */}
        <div className="flex items-center gap-3">
          <div
            className={cn(
              'w-12 h-12 rounded-[16px] bg-white p-1 flex items-center justify-center flex-shrink-0 overflow-hidden',
              isRunning
                ? 'ring-2 ring-emerald-400 shadow-[0_8px_20px_rgba(16,185,129,0.35)] animate-float'
                : 'shadow-[0_8px_18px_rgba(79,70,229,0.18),inset_0_2px_0_rgba(255,255,255,1)]',
            )}
          >
            <img src="/clay/autopilot.png" alt="Autopilot" className="w-full h-full object-contain" />
          </div>
          <div className="flex-1 min-w-0">
            <span className={cn('text-base font-extrabold font-display block leading-tight', isDark ? 'text-white' : 'text-slate-900')}>
              Autopilot Studio
            </span>
            <span className={cn('text-[11px]', isDark ? 'text-slate-400' : 'text-slate-500')}>
              Automated continuous scouting &amp; applying
            </span>
          </div>
          <span className={cn('text-[11px] font-bold px-3 py-1 rounded-full border', statusCls)}>
            {isRunning && <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1.5 animate-pulse align-middle" />}
            {statusLabel}
          </span>
        </div>

        {/* 90-day infinite daily loop banner */}
        {campaign && (
          <div className={cn('flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[11px] border flex-wrap',
            isDark ? 'bg-indigo-500/[0.06] border-indigo-500/20 text-slate-300' : 'bg-violet-50/70 border-violet-200/80 text-slate-700',
          )}>
            <div className="flex items-center gap-2 font-semibold">
              <span className={cn('px-1.5 py-0.5 rounded-md font-mono-num text-[10px] font-bold',
                isDark ? 'bg-indigo-500/20 text-indigo-300' : 'bg-violet-100 text-violet-700',
              )}>
                Day {campaign.dayNumber}/{campaign.targetDays}
              </span>
              <span>{campaign.daysRemaining}d left</span>
              <span className={isDark ? 'text-slate-500' : 'text-slate-400'}>·</span>
              <span className="font-mono-num">
                +{campaign.todayScoutedNewJobs} scouted · {campaign.dailyGoal > 0 ? `${campaign.todayApplied}/${campaign.dailyGoal} applied today` : `${campaign.todayApplied} applied today (until empty)`}
              </span>
            </div>
            <span className={cn('text-[10px] font-medium', isDark ? 'text-slate-400' : 'text-slate-500')}>
              {campaign.nextRunLabel}
            </span>
          </div>
        )}

        {/* Controls row: unified Start button when idle, or Pause/Resume + Stop when active */}
        <div className="flex items-center gap-2">
          {!isActive ? (
            <button
              onClick={onStart}
              disabled={!profileId || startPending}
              className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-[14px] text-xs font-bold cursor-pointer disabled:opacity-40 flex-1 clay-btn-primary"
            >
              <Play size={11} />
              {startPending ? 'Starting…' : 'Start Scouting & Applying'}
            </button>
          ) : (
            <div className="flex items-center gap-1.5 flex-1 justify-end">
              {isRunning ? (
                <button onClick={onPause}
                  className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer',
                    isDark ? 'glass border-white/[0.08] text-slate-300 hover:text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50',
                  )}
                  style={!isDark ? { boxShadow: '0 1px 4px rgba(0,0,0,0.06),inset 0 1px 0 rgba(255,255,255,0.9)' } : {}}
                >
                  <Pause size={11} /> Pause
                </button>
              ) : (
                <button onClick={onResume}
                  className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer',
                    isDark ? 'bg-indigo-600 hover:bg-indigo-500 text-white' : 'bg-gradient-to-b from-violet-600 to-purple-700 text-white',
                  )}
                  style={!isDark ? { boxShadow: '0 3px 10px rgba(109,40,217,0.4),inset 0 1px 0 rgba(255,255,255,0.15)' } : {}}
                >
                  <Play size={11} /> Resume
                </button>
              )}
              <button onClick={onStop} title="Stop session"
                className={cn('flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer',
                  isDark ? 'text-slate-500 hover:text-red-400 hover:bg-red-500/10 border-white/[0.06]' : 'bg-white border border-slate-200 text-slate-400 hover:text-red-500 hover:border-red-200',
                )}
                style={!isDark ? { boxShadow: '0 1px 4px rgba(0,0,0,0.06),inset 0 1px 0 rgba(255,255,255,0.9)' } : {}}
              >
                <Square size={9} /> Stop
              </button>
            </div>
          )}
        </div>

        {/* Current application state */}
        {isRunning && applyingActiveItem ? (
          <div
            className={cn('flex items-center gap-3 rounded-xl p-3',
              isDark ? 'bg-amber-500/[0.07] border border-amber-500/20' : 'bg-amber-50/70 border border-amber-200',
            )}
            style={!isDark ? { boxShadow: '0 2px 8px rgba(245,158,11,0.1),inset 0 1px 0 rgba(255,255,255,0.9)' } : {}}
          >
            <CompanyAvatar name={applyingActiveItem.companyName} size={36} />
            <div className="flex-1 min-w-0">
              <p className={cn('text-xs font-semibold truncate', isDark ? 'text-slate-100' : 'text-slate-800')}>{applyingActiveItem.jobTitle}</p>
              <p className={cn('text-[10px] mt-0.5 truncate', isDark ? 'text-slate-500' : 'text-slate-400')}>{applyingActiveItem.companyName}</p>
              <div className="flex items-center gap-1.5 mt-1">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse flex-shrink-0" />
                <p className={cn('text-[10px] font-medium', isDark ? 'text-amber-400' : 'text-amber-600')}>Filling form…</p>
              </div>
            </div>
          </div>
        ) : isRunning ? (
          <div className={cn('flex items-center gap-2 rounded-xl px-3 py-2.5',
            isDark ? 'bg-indigo-500/[0.06] border border-indigo-500/15' : 'bg-violet-50/60 border border-violet-200/60',
          )}>
            <span className="w-1.5 h-1.5 rounded-full bg-violet-500 animate-pulse flex-shrink-0" />
            <p className={cn('text-xs font-medium', isDark ? 'text-indigo-400' : 'text-violet-700')}>
              {campaign?.phase === 'SCOUTING'
                ? 'Scouting all job boards for new postings…'
                : campaign?.phase === 'SYNCING'
                  ? 'Syncing Gmail thank-you confirmations…'
                  : 'Loading next eligible jobs to apply…'}
            </p>
          </div>
        ) : isPaused ? (
          <div className={cn('flex items-center gap-2 rounded-xl px-3 py-2.5',
            isDark ? 'bg-amber-500/[0.06] border border-amber-500/15' : 'bg-amber-50/60 border border-amber-200/60',
          )}>
            <Pause size={12} className={cn('flex-shrink-0', isDark ? 'text-amber-400' : 'text-amber-600')} />
            <p className={cn('text-xs font-medium flex-1', isDark ? 'text-amber-400' : 'text-amber-700')}>Session paused</p>
            {applied > 0 && <span className={cn('text-[10px]', isDark ? 'text-slate-500' : 'text-slate-400')}>{applied} applied this session</span>}
          </div>
        ) : (
          <div className={cn('flex items-center gap-2 rounded-xl px-3 py-2.5',
            isDark ? 'bg-white/[0.03] border border-white/[0.06]' : 'bg-slate-50/50 border border-slate-200/60',
          )}>
            <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', campaign?.doneForToday ? 'bg-emerald-500' : isDark ? 'bg-slate-600' : 'bg-slate-300')} />
            <p className={cn('text-xs flex-1', isDark ? 'text-slate-400' : 'text-slate-500')}>
              {campaign?.phase === 'OFFER_RECEIVED'
                ? 'Offer received — daily campaign goal achieved!'
                : campaign?.doneForToday
                  ? `Done for today (${campaign.todayApplied} applied, +${campaign.todayScoutedNewJobs} scouted) · Next auto-run ${campaign.nextRunLabel.toLowerCase()}`
                  : campaign?.phase === 'WAITING'
                    ? `Daily loop armed · Auto-runs ${campaign.nextRunLabel.toLowerCase()}`
                    : lastActivity
                      ? `Last active ${formatRelative(lastActivity)} · ${applied} applied`
                      : 'Daily campaign armed and starting…'}
            </p>
          </div>
        )}

        {/* Continuous daily progress bar — shown when active or applications exist today */}
        {(isActive || todayApplied > 0) && (
          <div className={cn('rounded-xl px-3 py-2.5',
            isDark ? 'bg-white/[0.03] border border-white/[0.06]' : 'bg-slate-50/60 border border-slate-200/60',
          )}>
            <div className="flex items-center justify-between mb-1.5">
              <span className={cn('text-[10px] font-semibold', isDark ? 'text-slate-400' : 'text-slate-500')}>
                Today&apos;s Progress
              </span>
              <span className={cn('text-[10px] tabular-nums', isDark ? 'text-slate-500' : 'text-slate-400')}>
                {todayApplied} applied · {discoveredCount} remaining{failed > 0 ? ` · ${failed} failed` : ''}
              </span>
            </div>
            <div className={cn('h-1.5 rounded-full overflow-hidden', isDark ? 'bg-white/[0.06]' : 'bg-slate-200')}>
              <div
                className={cn('h-full rounded-full transition-all duration-500', isRunning ? (isDark ? 'bg-indigo-500' : 'bg-violet-500') : (isDark ? 'bg-emerald-500' : 'bg-emerald-500'))}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Pipeline stats strip */}
        <div
          className={cn('flex items-center rounded-xl overflow-hidden',
            isDark ? 'border border-white/[0.06] bg-white/[0.02]' : 'border border-slate-100 bg-white',
          )}
          style={!isDark ? { boxShadow: '0 1px 4px rgba(0,0,0,0.04),inset 0 1px 0 rgba(255,255,255,0.9)' } : {}}
        >
          {pipelineStats.map(({ label, value, color }, i) => (
            <div
              key={label}
              className={cn(
                'flex-1 flex flex-col items-center py-2.5',
                i < 3 && (isDark ? 'border-r border-white/[0.06]' : 'border-r border-slate-100'),
              )}
            >
              <span className={cn('text-sm font-bold tabular-nums leading-none', color)}>{value.toLocaleString()}</span>
              <span className={cn('text-[9px] mt-0.5 leading-none', isDark ? 'text-slate-600' : 'text-slate-400')}>{label}</span>
            </div>
          ))}
        </div>

        {/* Footer: session totals */}
        {jobsScanned > 0 && (
          <p className={cn('text-[10px]', isDark ? 'text-slate-600' : 'text-slate-400')}>
            {jobsScanned.toLocaleString()} scanned · {applied} applied · {failed + skipped} failed
          </p>
        )}
      </div>
    </div>
  );
}

// ── Activity sparkline ────────────────────────────────────────────────────────

function ActivityCalendar({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const today = new Date();
  const dateMap = new Map<string, number>();
  entries.forEach((e) => {
    const raw = e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc;
    if (!raw) return;
    const ds = raw.slice(0, 10);
    dateMap.set(ds, (dateMap.get(ds) ?? 0) + 1);
  });

  const days = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() - (29 - i));
    return { date: d.toISOString().slice(0, 10), count: dateMap.get(d.toISOString().slice(0, 10)) ?? 0 };
  });

  const maxCount  = Math.max(1, ...days.map((d) => d.count));
  const total     = days.reduce((s, d) => s + d.count, 0);
  const todayVal  = days[29].count;
  const bestVal   = Math.max(0, ...days.map((d) => d.count));
  let streak = 0;
  for (let i = 29; i >= 0; i--) { if (days[i].count > 0) streak++; else break; }

  // SVG area sparkline
  const W = 192, H = 56;
  const pts = days.map((d, i) => ({
    x: (i / 29) * W,
    y: total > 0 ? H - (d.count / maxCount) * H * 0.88 - H * 0.06 : H * 0.9,
  }));

  let linePath = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const cpx = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * 0.5;
    linePath += ` C ${cpx.toFixed(1)} ${pts[i-1].y.toFixed(1)}, ${cpx.toFixed(1)} ${pts[i].y.toFixed(1)}, ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
  }
  const areaPath = `${linePath} L ${W} ${H} L 0 ${H} Z`;
  const lc = isDark ? '#2dd4bf' : '#0d9488';

  return (
    <div
      className={cn('px-5 py-5 flex-shrink-0 flex flex-col w-full md:w-[252px]', isDark ? 'clay-panel-dark' : 'clay-panel')}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-[14px] bg-white p-1 flex-shrink-0 shadow-[0_6px_14px_rgba(245,158,11,0.22),inset_0_2px_0_rgba(255,255,255,1)]">
            <img src="/clay/streak.png" alt="Streak" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <span className={cn('text-xs font-extrabold font-display block', isDark ? 'text-white' : 'text-slate-900')}>Momentum</span>
            <p className={cn('text-[10px] mt-0.5', isDark ? 'text-slate-400' : 'text-slate-500')}>last 30 days</p>
          </div>
        </div>
        <div className="text-right">
          <span className={cn('text-xl font-extrabold font-mono-num leading-none', isDark ? 'text-white' : 'text-indigo-700')}>{total}</span>
          <p className={cn('text-[9px] mt-0.5', isDark ? 'text-slate-500' : 'text-slate-400')}>total</p>
        </div>
      </div>

      {/* SVG sparkline */}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', overflow: 'visible' }}>
        <defs>
          <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lc} stopOpacity={isDark ? 0.28 : 0.18} />
            <stop offset="100%" stopColor={lc} stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#spark-fill)" />
        <path d={linePath} fill="none" stroke={lc} strokeWidth={1.5} strokeLinecap="round" />
        <circle cx={pts[29].x} cy={pts[29].y} r={4} fill={lc} fillOpacity={0.2} />
        <circle cx={pts[29].x} cy={pts[29].y} r={2.5} fill={lc} />
      </svg>

      {/* Stat chips */}
      <div className="flex gap-2 mt-3">
        <div className={cn('flex-1 rounded-xl px-2.5 py-1.5', isDark ? 'bg-indigo-500/10 border border-indigo-500/20' : 'bg-violet-50 border border-violet-100')}>
          <p className={cn('text-[9px] leading-none', isDark ? 'text-indigo-400/70' : 'text-violet-400')}>today</p>
          <p className={cn('text-sm font-bold tabular-nums mt-0.5 leading-none', isDark ? 'text-indigo-300' : 'text-violet-700')}>{todayVal}</p>
        </div>
        <div className={cn('flex-1 rounded-xl px-2.5 py-1.5', isDark ? 'bg-emerald-500/10 border border-emerald-500/20' : 'bg-emerald-50 border border-emerald-100')}>
          <p className={cn('text-[9px] leading-none', isDark ? 'text-emerald-400/70' : 'text-emerald-500')}>best</p>
          <p className={cn('text-sm font-bold tabular-nums mt-0.5 leading-none', isDark ? 'text-emerald-300' : 'text-emerald-700')}>{bestVal}</p>
        </div>
        <div className={cn('flex-1 rounded-xl px-2.5 py-1.5', isDark ? 'bg-orange-500/10 border border-orange-500/20' : 'bg-orange-50 border border-orange-100')}>
          <p className={cn('text-[9px] leading-none', isDark ? 'text-orange-400/70' : 'text-orange-400')}>streak</p>
          <p className={cn('text-sm font-bold tabular-nums mt-0.5 leading-none', isDark ? 'text-orange-300' : 'text-orange-600')}>{streak > 0 ? `${streak}d` : '—'}</p>
        </div>
      </div>
    </div>
  );
}

// ── Kanban empty state ────────────────────────────────────────────────────────

function KanbanEmpty({ icon: Icon, title, body, iconCls }: {
  icon: React.ElementType; title: string; body: string; iconCls: string;
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <div className="flex flex-col items-center justify-center py-8 px-4 text-center">
      <div className={cn('w-12 h-12 rounded-2xl flex items-center justify-center mb-3', iconCls)}
        style={!isDark ? { boxShadow: '0 2px 8px rgba(0,0,0,0.06),inset 0 1px 0 rgba(255,255,255,0.9)' } : {}}
      >
        <Icon size={20} className="opacity-70" />
      </div>
      <p className={cn('text-xs font-semibold mb-1', isDark ? 'text-slate-400' : 'text-slate-600')}>{title}</p>
      <p className={cn('text-[10px] leading-relaxed', isDark ? 'text-slate-600' : 'text-slate-400')}>{body}</p>
    </div>
  );
}

// ── Kanban column ─────────────────────────────────────────────────────────────

type ColVariant = 'violet' | 'amber' | 'orange' | 'purple' | 'emerald';

const COL_LIGHT: Record<ColVariant, { bg: string; border: string; shadow: string; headerBg: string }> = {
  violet:  { bg: 'linear-gradient(180deg,#e9faf7 0%,#ffffff 52%)', border: 'rgba(20,184,166,0.28)', shadow: '0 8px 24px rgba(15,118,110,0.08),0 2px 6px rgba(0,0,0,0.04),inset 0 1px 0 rgba(255,255,255,1)', headerBg: 'rgba(204,251,241,0.65)' },
  amber:   { bg: 'linear-gradient(180deg,#fcf9e8 0%,#ffffff 52%)', border: 'rgba(234,179,8,0.32)',  shadow: '0 8px 24px rgba(202,138,4,0.08),0 2px 6px rgba(0,0,0,0.04),inset 0 1px 0 rgba(255,255,255,1)',  headerBg: 'rgba(254,243,199,0.7)' },
  orange:  { bg: 'linear-gradient(180deg,#edf6ff 0%,#ffffff 52%)', border: 'rgba(56,189,248,0.32)', shadow: '0 8px 24px rgba(2,132,199,0.08),0 2px 6px rgba(0,0,0,0.04),inset 0 1px 0 rgba(255,255,255,1)',  headerBg: 'rgba(224,242,254,0.72)' },
  purple:  { bg: 'linear-gradient(180deg,#f1f5f4 0%,#ffffff 52%)', border: 'rgba(148,163,184,0.32)', shadow: '0 8px 24px rgba(71,85,105,0.07),0 2px 6px rgba(0,0,0,0.04),inset 0 1px 0 rgba(255,255,255,1)', headerBg: 'rgba(226,232,240,0.65)' },
  emerald: { bg: 'linear-gradient(180deg,#ecfdf5 0%,#ffffff 52%)', border: 'rgba(52,211,153,0.35)', shadow: '0 8px 24px rgba(16,185,129,0.09),0 2px 6px rgba(0,0,0,0.04),inset 0 1px 0 rgba(255,255,255,1)', headerBg: 'rgba(209,250,229,0.68)' },
};

// Hover toolbar shared by every board card: open · add-to-queue-again · delete.
// Dispatches to the right backend by card kind. onPointerDown stops propagation so
// clicking an action never starts a drag.
function CardActions({ card }: { card: BoardCard }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const toast = useToast();
  const enqueue = useEnqueueJob();
  const deleteListing = useDeleteListing();
  const deleteQueueItem = useDeleteQueueItem();
  const deleteLedger = useDeleteLedgerEntry();
  const deleteDeferred = useDeleteDeferredJob();

  const doDelete = () => {
    if (card.kind === 'match') deleteListing.mutate(card.entityId);
    else if (card.kind === 'queued') deleteQueueItem.mutate(card.entityId);
    else if (card.kind === 'ledger') deleteLedger.mutate(card.entityId);
    else deleteDeferred.mutate(card.entityId);
    toast({ message: `Removed ${card.company} — ${card.title}`, variant: 'default' });
  };

  const doRequeue = () => {
    enqueue.mutate({
      candidateProfileId: card.candidateProfileId,
      jobListingId: card.jobListingId ?? '',
      companyName: card.company,
      jobTitle: card.title,
      applyUrl: card.applyUrl,
      fitScore: card.fitScore ?? undefined,
    });
    toast({ message: `Queued ${card.company} — ${card.title}`, variant: 'success' });
  };

  const btn = (hover: string) =>
    cn('p-1 rounded-md transition-colors cursor-pointer', isDark ? `text-slate-400 ${hover}` : `text-slate-400 ${hover}`);

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute top-1.5 right-1.5 flex items-center gap-0.5 opacity-0 group-hover/drag:opacity-100 transition-opacity z-20 rounded-lg p-0.5"
      style={{ background: isDark ? 'rgba(10,10,24,0.72)' : 'rgba(255,255,255,0.9)', backdropFilter: 'blur(4px)' }}
    >
      <a href={card.applyUrl} target="_blank" rel="noopener noreferrer" title="Open application"
        className={btn(isDark ? 'hover:text-indigo-300 hover:bg-indigo-500/15' : 'hover:text-violet-600 hover:bg-violet-50')}>
        <ExternalLink size={11} />
      </a>
      {card.kind !== 'queued' && (
        <button onClick={doRequeue} title="Add to queue again"
          className={btn(isDark ? 'hover:text-amber-300 hover:bg-amber-500/15' : 'hover:text-amber-600 hover:bg-amber-50')}>
          <Send size={11} />
        </button>
      )}
      <button onClick={doDelete} title="Delete"
        className={btn(isDark ? 'hover:text-red-400 hover:bg-red-500/15' : 'hover:text-red-500 hover:bg-red-50')}>
        <Trash2 size={11} />
      </button>
    </div>
  );
}

// Wraps any existing card visual to make it draggable and attach the hover toolbar.
function DraggableBoardCard({ card, children }: { card: BoardCard; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: card.id, data: { card } });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={cn('relative group/drag cursor-grab active:cursor-grabbing outline-none', isDragging && 'card-dragging')}
    >
      {children}
      <CardActions card={card} />
    </div>
  );
}

function KanbanColumn({
  title, count, dotCls, dotColor, children, emptySlot, actions, variant, isEmpty, columnId,
}: {
  title: string; count: number; dotCls: string; dotColor: string;
  children: React.ReactNode; emptySlot: React.ReactNode;
  actions?: React.ReactNode; variant: ColVariant; isEmpty?: boolean; columnId?: ColumnId;
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const lc = COL_LIGHT[variant];
  const { setNodeRef, isOver } = useDroppable({ id: columnId ?? `noop-${title}`, disabled: !columnId });

  return (
    <div
      ref={setNodeRef}
      className={cn('flex flex-col rounded-[22px] overflow-hidden flex-1 min-w-[205px]', isDark ? 'clay-card-dark hover:transform-none' : '', isOver && columnId && 'col-drop-active')}
      style={!isDark ? { background: lc.bg, border: '1px solid rgba(255,255,255,0.9)', boxShadow: 'inset 0 2px 1px rgba(255,255,255,0.95), inset 0 -4px 10px rgba(79,70,229,0.06), 0 12px 26px -6px rgba(79,70,229,0.1)' } : {}}
    >
      {/* Column header */}
      <div
        className={cn('flex items-center gap-2 px-3.5 py-3 border-b flex-shrink-0', isDark ? 'border-white/[0.07] bg-white/[0.03]' : '')}
        style={!isDark ? { background: lc.headerBg, borderBottom: `1px solid ${lc.border}` } : {}}
      >
        <span className={cn('w-2 h-2 rounded-full flex-shrink-0', dotCls)} style={dotColor ? { background: dotColor } : {}} />
        <span className={cn('text-xs font-bold flex-1 tracking-tight', isDark ? 'text-slate-200' : 'text-slate-800')}>{title}</span>
        <span className={cn(
          'text-[11px] font-bold font-mono-num px-2 py-0.5 rounded-full',
          isDark ? 'bg-white/[0.08] text-slate-300' : 'bg-white/80 text-slate-600',
        )}
          style={!isDark ? { boxShadow: '0 1px 2px rgba(0,0,0,0.06)' } : {}}
        >{count}</span>
        {actions}
      </div>

      {/* Column body */}
      <div className="flex flex-col gap-2 p-2.5 overflow-y-auto flex-1" style={{ maxHeight: '52vh' }}>
        {(isEmpty ?? count === 0) ? emptySlot : children}
      </div>
    </div>
  );
}

// ── Card clay style helpers ───────────────────────────────────────────────────

const CARD_LIGHT = 'bg-white rounded-xl border border-slate-100';
const CARD_LIGHT_HOVER = 'hover:border-violet-200 hover:scale-[1.01]';
const CARD_SHADOW = { boxShadow: '0 2px 8px rgba(0,0,0,0.06),0 1px 2px rgba(0,0,0,0.04),inset 0 1px 0 rgba(255,255,255,0.9)' };
const CARD_SHADOW_HOVER = '0 4px 12px rgba(0,0,0,0.09),0 1px 3px rgba(0,0,0,0.05),inset 0 1px 0 rgba(255,255,255,0.9)';

// ── Job cards ─────────────────────────────────────────────────────────────────

function DiscoveredCard({ match, isOutgoing }: { match: CompassMatch; isOutgoing?: boolean }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [hovered, setHovered] = useState(false);
  return (
    <div
      className={cn('rounded-xl p-3 transition-all group cursor-default',
        isDark ? 'border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04]' : `${CARD_LIGHT} ${CARD_LIGHT_HOVER}`,
        isOutgoing && 'animate-card-outgoing',
      )}
      style={!isDark ? { ...CARD_SHADOW, ...(hovered ? { boxShadow: CARD_SHADOW_HOVER } : {}) } : {}}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="flex items-start gap-2.5">
        <CompanyAvatar name={match.companyName} size={32} />
        <div className="flex-1 min-w-0">
          <p className={cn('text-xs font-semibold leading-tight truncate', isDark ? 'text-slate-100' : 'text-slate-800')}>{match.jobTitle}</p>
          <p className={cn('text-[10px] mt-0.5 truncate', isDark ? 'text-slate-500' : 'text-slate-400')}>
            {match.companyName}{match.locationText && <> · {match.locationText}</>}
          </p>
        </div>
        <a href={match.applyUrl} target="_blank" rel="noopener noreferrer"
          className={cn('flex-shrink-0 p-1 rounded-lg transition-all opacity-0 group-hover:opacity-100', isDark ? 'text-slate-600 hover:text-indigo-400 hover:bg-indigo-500/10' : 'text-slate-300 hover:text-violet-500 hover:bg-violet-50')}>
          <ExternalLink size={11} />
        </a>
      </div>
      {match.matchScore >= 70 && (
        <div className={cn(
          'mt-2 inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded-lg',
          isDark ? 'text-indigo-400 bg-indigo-500/10' : 'text-violet-700 bg-violet-50',
        )}>
          {match.matchScore}% match
        </div>
      )}
    </div>
  );
}

function ApplyingCard({ item, isNew, staggerIndex }: { item: VigilQueueItem; isNew?: boolean; staggerIndex?: number }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const isActive = item.status === VigilQueueItemStatus.Applying;
  return (
    <div
      className={cn('rounded-xl p-3 transition-all',
        isDark
          ? isActive ? 'border border-amber-500/25 bg-amber-500/[0.06]' : 'border border-white/[0.06] bg-white/[0.02]'
          : isActive ? 'border border-amber-200 bg-amber-50/70' : CARD_LIGHT,
        isNew && 'animate-card-enter',
      )}
      style={{
        ...((!isDark && !isActive) ? CARD_SHADOW : (!isDark && isActive) ? { boxShadow: '0 2px 8px rgba(245,158,11,0.12),inset 0 1px 0 rgba(255,255,255,0.9)' } : {}),
        ...(isNew && staggerIndex ? { animationDelay: `${staggerIndex * 45}ms` } : {}),
      }}
    >
      <div className="flex items-start gap-2.5">
        <CompanyAvatar name={item.companyName} size={32} />
        <div className="flex-1 min-w-0">
          <p className={cn('text-xs font-semibold leading-tight truncate', isDark ? 'text-slate-100' : 'text-slate-800')}>{item.jobTitle}</p>
          <p className={cn('text-[10px] mt-0.5 truncate', isDark ? 'text-slate-500' : 'text-slate-400')}>{item.companyName}</p>
        </div>
        {isActive && <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse flex-shrink-0 mt-1" />}
      </div>
      {isActive && <p className={cn('text-[10px] mt-2 font-medium', isDark ? 'text-amber-500' : 'text-amber-600')}>Filling form…</p>}
    </div>
  );
}

function SubmittedCard({ entry, isNew }: { entry: ApplicationTrackerEntry; isNew?: boolean }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [hovered, setHovered] = useState(false);
  return (
    <div
      className={cn('rounded-xl p-3 transition-all group cursor-default',
        isDark ? 'border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04]' : `${CARD_LIGHT} ${CARD_LIGHT_HOVER}`,
        isNew && 'animate-card-enter animate-card-success',
      )}
      style={!isDark ? { ...CARD_SHADOW, ...(hovered ? { boxShadow: CARD_SHADOW_HOVER } : {}) } : {}}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="flex items-start gap-2.5">
        <CompanyAvatar name={entry.companyName} size={32} />
        <div className="flex-1 min-w-0">
          <p className={cn('text-xs font-semibold leading-tight truncate', isDark ? 'text-slate-100' : 'text-slate-800')}>{entry.jobTitle}</p>
          <p className={cn('text-[10px] mt-0.5 truncate', isDark ? 'text-slate-500' : 'text-slate-400')}>{entry.companyName}</p>
        </div>
        <a href={entry.applyUrl} target="_blank" rel="noopener noreferrer"
          className={cn('flex-shrink-0 p-1 rounded-lg transition-all opacity-0 group-hover:opacity-100', isDark ? 'text-slate-600 hover:text-emerald-400' : 'text-slate-300 hover:text-emerald-600')}>
          <ExternalLink size={11} />
        </a>
      </div>
      <div className="flex items-center gap-1.5 mt-2">
        <span className={cn('w-1.5 h-1.5 rounded-full', isDark ? 'bg-emerald-400' : 'bg-emerald-500')} />
        <p className={cn('text-[10px]', isDark ? 'text-slate-500' : 'text-slate-400')}>
          {formatRelative(entry.applicationSubmittedAtUtc ?? entry.stageLastUpdatedAtUtc)}
        </p>
        {entry.applicationOrigin === 'MANUAL' && (
          <span
            className={cn(
              'ml-auto text-[9px] font-semibold px-1.5 py-0.5 rounded-full border',
              isDark
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25'
                : 'bg-cyan-50 text-cyan-700 border-cyan-200',
            )}
          >
            Manual{entry.sourcePlatform ? ` · ${entry.sourcePlatform}` : ''}
          </span>
        )}
      </div>
    </div>
  );
}

// ── Deferred card ─────────────────────────────────────────────────────────────

function DeferredCard({ job }: { job: DeferredJob }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const isCap = job.reason === DeferredReason.CompanyCap || job.reason === DeferredReason.InFlightCap;
  const isBlocked = job.reason === DeferredReason.Blocklisted;
  const isSenior = job.reason === DeferredReason.SeniorRole;

  const reasonLabel = isCap ? 'Company cap' : isBlocked ? 'Blocklisted' : 'Senior role';
  const reasonCls = isCap
    ? (isDark ? 'text-amber-400 bg-amber-500/10' : 'text-amber-700 bg-amber-50')
    : isBlocked
    ? (isDark ? 'text-red-400 bg-red-500/10' : 'text-red-700 bg-red-50')
    : (isDark ? 'text-slate-400 bg-slate-500/10' : 'text-slate-600 bg-slate-100');

  const eligibleDate = job.nextEligibleAtUtc ? new Date(job.nextEligibleAtUtc) : null;
  const daysUntil = eligibleDate
    ? Math.ceil((eligibleDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

  return (
    <div
      className={cn('rounded-xl p-3', isDark ? 'border border-white/[0.06] bg-white/[0.015]' : 'bg-white border border-slate-100')}
      style={!isDark ? { boxShadow: '0 2px 6px rgba(0,0,0,0.05),inset 0 1px 0 rgba(255,255,255,0.9)' } : {}}
    >
      <div className="flex items-start gap-2.5">
        <CompanyAvatar name={job.companyName} size={30} />
        <div className="flex-1 min-w-0">
          <p className={cn('text-xs font-semibold leading-tight truncate', isDark ? 'text-slate-100' : 'text-slate-800')}>{job.jobTitle}</p>
          <p className={cn('text-[10px] mt-0.5 truncate', isDark ? 'text-slate-500' : 'text-slate-400')}>{job.companyName}</p>
        </div>
        <span className={cn('text-[9px] font-semibold px-1.5 py-0.5 rounded-full flex-shrink-0', reasonCls)}>{reasonLabel}</span>
      </div>

      {job.capDetail && (
        <p className={cn('text-[9px] mt-1.5', isDark ? 'text-slate-600' : 'text-slate-400')}>
          {job.capDetail}
        </p>
      )}

      {isCap && eligibleDate && (
        <div className={cn('flex items-center gap-1.5 mt-2 rounded-lg px-2 py-1',
          isDark ? 'bg-amber-500/[0.07] border border-amber-500/15' : 'bg-amber-50 border border-amber-100',
        )}>
          <CalendarClock size={9} className={isDark ? 'text-amber-500' : 'text-amber-600'} />
          <span className={cn('text-[9px] font-medium', isDark ? 'text-amber-400' : 'text-amber-700')}>
            {daysUntil !== null && daysUntil <= 0
              ? 'Eligible now — will retry next batch'
              : daysUntil === 1
              ? 'Eligible tomorrow'
              : `Eligible in ${daysUntil} days`}
          </span>
          <span className={cn('text-[9px] ml-auto', isDark ? 'text-slate-600' : 'text-slate-400')}>
            {eligibleDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </span>
        </div>
      )}

      {(isBlocked || isSenior) && (
        <div className={cn('flex items-center gap-1.5 mt-2 rounded-lg px-2 py-1',
          isDark ? 'bg-white/[0.03] border border-white/[0.06]' : 'bg-slate-50 border border-slate-100',
        )}>
          {isBlocked ? <ShieldOff size={9} className={isDark ? 'text-slate-500' : 'text-slate-400'} /> : <Ban size={9} className={isDark ? 'text-slate-500' : 'text-slate-400'} />}
          <span className={cn('text-[9px]', isDark ? 'text-slate-600' : 'text-slate-400')}>
            {isBlocked ? 'Remove from blocklist to apply' : 'Role level too senior for auto-apply'}
          </span>
        </div>
      )}

      <a
        href={job.applyUrl} target="_blank" rel="noopener noreferrer"
        className={cn('mt-2 w-full flex items-center justify-center gap-1.5 text-[10px] font-medium rounded-lg py-1 transition-all',
          isDark ? 'text-slate-600 hover:text-indigo-400' : 'text-slate-400 hover:text-violet-600',
        )}
      >
        <ExternalLink size={9} /> View job
      </a>
    </div>
  );
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

export function Dashboard() {
  const qc = useQueryClient();
  const { toggle: openProfile } = useProfileDrawer();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const { data: profiles, isLoading: profilesLoading } = useProfiles();
  const profileId = profiles?.[0]?.candidateProfileId ?? '';

  const { data: matchesResult } = useMatches(profileId);
  const { data: entries = [] } = useLedgerEntries(profileId || undefined);
  const { data: queue = [] } = useVigilQueue();
  const { data: autopilot } = useAutopilotStatus();
  const { data: vigilSettings } = useVigilSettings();
  const { data: pendingQuestions = [] } = usePendingQuestions(profileId);

  const [expandedCols, setExpandedCols] = useState<Record<string, boolean>>({});
  const [originFilter, setOriginFilter] = useState<'all' | 'AUTOPILOT' | 'MANUAL'>('all');
  const toggleColExpand = (key: string) => setExpandedCols((p) => ({ ...p, [key]: !p[key] }));

  const updateStage = useUpdateStage();
  const clearScout = useClearScout();
  const clearQueue = useClearQueue();
  const { data: deferredJobs = [] } = useDeferredJobs();
  const enqueueJob = useEnqueueJob();
  const deleteLedgerEntry = useDeleteLedgerEntry();
  const deleteDeferredJob = useDeleteDeferredJob();
  const deleteQueueItem = useDeleteQueueItem();
  const toast = useToast();

  // Clear every card in a column by firing the right per-item delete for each.
  const clearColumn = (
    label: string,
    items: Array<{ kind: 'ledger' | 'deferred' | 'queued'; id: string }>,
  ) => {
    items.forEach((it) => {
      if (it.kind === 'ledger') deleteLedgerEntry.mutate(it.id);
      else if (it.kind === 'deferred') deleteDeferredJob.mutate(it.id);
      else deleteQueueItem.mutate(it.id);
    });
    toast({ message: `Cleared ${items.length} from ${label}`, variant: 'default' });
  };

  const columnClearBtn = (
    label: string,
    items: Array<{ kind: 'ledger' | 'deferred' | 'queued'; id: string }>,
  ) =>
    items.length > 0 ? (
      <button
        onClick={() => clearColumn(label, items)}
        className={cn('p-1 rounded-lg transition-all cursor-pointer', isDark ? 'text-slate-600 hover:text-red-400 hover:bg-red-500/10' : 'text-slate-400 hover:text-red-500 hover:bg-red-50')}
        title={`Clear all in ${label}`}
      >
        <Trash2 size={11} />
      </button>
    ) : undefined;

  // ── Drag & drop ─────────────────────────────────────────────────────────────
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [activeCard, setActiveCard] = useState<BoardCard | null>(null);

  const handleDragStart = (e: DragStartEvent) => {
    setActiveCard((e.active.data.current?.card as BoardCard) ?? null);
  };

  const handleDragEnd = (e: DragEndEvent) => {
    setActiveCard(null);
    const card = e.active.data.current?.card as BoardCard | undefined;
    const target = e.over?.id as ColumnId | undefined;
    if (!card || !target) return;
    const action = resolveDrop(card, target);
    if (action.type === 'noop') {
      if (action.reason) toast({ message: action.reason, variant: 'default' });
      return;
    }
    if (action.type === 'enqueue') {
      enqueueJob.mutate({
        candidateProfileId: card.candidateProfileId,
        jobListingId: card.jobListingId ?? '',
        companyName: card.company,
        jobTitle: card.title,
        applyUrl: card.applyUrl,
        fitScore: card.fitScore ?? undefined,
      });
      toast({ message: `Queued ${card.company} — ${card.title}`, variant: 'success' });
    } else if (action.type === 'setStage') {
      const prevStage =
        card.kind === 'ledger' ? (card.raw as ApplicationTrackerEntry).currentLifecycleStage : undefined;
      updateStage.mutate({ id: card.entityId, stage: action.stage });
      toast({
        message: `Moved ${card.company} → ${COLUMN_LABEL[target]}`,
        variant: 'success',
        actionLabel: prevStage ? 'Undo' : undefined,
        onAction: prevStage ? () => updateStage.mutate({ id: card.entityId, stage: prevStage }) : undefined,
      });
    }
  };

  const triggerDailyCampaign = useTriggerDailyCampaign();
  const pauseAutopilot = usePauseAutopilot();
  const resumeAutopilot = useResumeAutopilot();
  const stopAutopilot = useStopAutopilot();
  const refreshBoards = useRefreshAllBoards();
  const runEmailSync = useRunEmailSync();

  const prevAutopilotStateRef = useRef<string | null>(null);

  // Animation tracking
  const [animatingOutIds] = useState<Set<string>>(new Set()); // jobListingIds leaving Discovered
  const [animatingInIds, setAnimatingInIds]     = useState<Set<string>>(new Set()); // vigilQueueItemIds entering Queued
  const [flashSuccessIds, setFlashSuccessIds]   = useState<Set<string>>(new Set()); // entryIds flashing in Submitted
  const prevPendingIdsRef  = useRef<Set<string>>(new Set());
  const prevLedgerIdsRef   = useRef<Set<string>>(new Set());
  const prevSubmittedIdsRef = useRef<Set<string>>(new Set());
  const submittedInitedRef  = useRef(false);

  // Filter state
  const [matchFilter, setMatchFilter] = useState<MatchFilter>('all');
  const [companySearch, setCompanySearch] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  // Reset confirm state
  const [confirmReset, setConfirmReset] = useState(false);
  // Cutoff time: entries submitted before this are hidden; new ones after a batch appear automatically
  const [submittedClearedAt, setSubmittedClearedAt] = useState<Date | null>(null);
  const confirmResetRef = useRef<HTMLDivElement>(null);
  const [agentTipDismissed, setAgentTipDismissed] = useState<boolean>(() => {
    try { return localStorage.getItem('zapply-agent-tip-dismissed') === '1'; }
    catch { return false; }
  });

  useEffect(() => {
    if (!filterOpen) return;
    const handler = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) setFilterOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [filterOpen]);

  useEffect(() => {
    if (!confirmReset) return;
    const handler = (e: MouseEvent) => {
      if (confirmResetRef.current && !confirmResetRef.current.contains(e.target as Node)) setConfirmReset(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [confirmReset]);

  useEffect(() => {
    const prev = prevAutopilotStateRef.current;
    const curr = autopilot?.state ?? null;
    prevAutopilotStateRef.current = curr;
    if (prev === AutopilotState.Running && curr !== AutopilotState.Running) {
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['matches'] });
      qc.invalidateQueries({ queryKey: ['vigil-queue'] });
    }
  }, [autopilot?.state]);

  // ── Derived data (must be declared before the effects that use them in deps) ──

  const isRunning = autopilot?.state === AutopilotState.Running;
  const isPaused = autopilot?.state === AutopilotState.Paused;
  const isActive = isRunning || isPaused;

  // Active queue IDs (pending + currently applying) — exclude from Discovered
  const activeQueueIds = new Set(
    queue
      .filter((q) => q.status === VigilQueueItemStatus.Pending || q.status === VigilQueueItemStatus.Applying)
      .map((q) => q.jobListingId),
  );
  // Ledger dedup: by jobListingId AND normalized applyUrl (cross-restart safety —
  // re-scouted jobs get new jobListingId but same URL, so check both)
  const ledgerJobIds   = new Set(entries.map((e) => e.jobListingId));
  const normalizeUrl   = (u: string) => u.replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
  const ledgerApplyUrls = new Set(entries.map((e) => normalizeUrl(e.applyUrl)));
  // Jobs already routed to a deferred column (waiting-for-cap / filtered) leave Discovered.
  const deferredJobIds   = new Set(deferredJobs.map((j) => j.jobListingId));
  const deferredApplyUrls = new Set(deferredJobs.map((j) => normalizeUrl(j.applyUrl)));

  // Dedup compass matches by normalized applyUrl (same job cross-posted to multiple boards)
  const seenUrls = new Set<string>();
  const deduped = (matchesResult?.matches ?? []).filter((m) => {
    const key = normalizeUrl(m.applyUrl);
    if (seenUrls.has(key)) return false;
    seenUrls.add(key);
    return true;
  });

  const allDiscovered = deduped.filter(
    (m) =>
      !activeQueueIds.has(m.jobListingId) &&
      !ledgerJobIds.has(m.jobListingId) &&
      !ledgerApplyUrls.has(normalizeUrl(m.applyUrl)) &&
      !deferredJobIds.has(m.jobListingId) &&
      !deferredApplyUrls.has(normalizeUrl(m.applyUrl)) &&
      // Hide below-threshold jobs — autopilot never applies to them (minFitScore gate),
      // so showing them just clogs Discovered forever.
      m.matchScore >= (vigilSettings?.minFitScore ?? 50) &&
      // Hide senior/staff/principal/lead roles — these are handled manually, and
      // autopilot would skip them anyway (SENIOR_ROLE filter).
      !isSeniorRole(m.jobTitle),
  );
  const pendingItems  = queue.filter((q) => q.status === VigilQueueItemStatus.Pending);
  const applyingItems = queue.filter((q) => q.status === VigilQueueItemStatus.Applying);

  const allSubmitted   = entries.filter((e) => e.currentLifecycleStage === ApplicationLifecycleStage.Submitted);
  const allQueued      = pendingItems;
  const allApplying    = applyingItems;
  const allCappedJobs  = deferredJobs.filter((j) => j.reason === DeferredReason.CompanyCap || j.reason === DeferredReason.InFlightCap);

  // Animation effects — declared after derived data so deps arrays resolve correctly
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const currentIds = new Set(pendingItems.map((i) => i.vigilQueueItemId));
    const prevIds = prevPendingIdsRef.current;
    const newIds = new Set([...currentIds].filter((id) => !prevIds.has(id)));
    prevPendingIdsRef.current = currentIds;
    if (newIds.size === 0) return;
    setAnimatingInIds((prev) => new Set([...prev, ...newIds]));
    const t = setTimeout(() => setAnimatingInIds((prev) => { const n = new Set(prev); newIds.forEach((id) => n.delete(id)); return n; }), 700);
    return () => clearTimeout(t);
  }, [pendingItems]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const currentIds = new Set(entries.map((e) => e.applicationTrackerEntryId));
    const prevIds = prevLedgerIdsRef.current;
    const newIds = new Set([...currentIds].filter((id) => !prevIds.has(id)));
    prevLedgerIdsRef.current = currentIds;
    if (newIds.size === 0) return;
    setFlashSuccessIds((prev) => new Set([...prev, ...newIds]));
    const t = setTimeout(() => setFlashSuccessIds((prev) => { const n = new Set(prev); newIds.forEach((id) => n.delete(id)); return n; }), 1100);
    return () => clearTimeout(t);
  }, [entries]);

  // Celebrate 🎉 when an application newly reaches the Submitted stage (not on first load).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const submittedIds = new Set(
      entries.filter((e) => e.currentLifecycleStage === ApplicationLifecycleStage.Submitted).map((e) => e.applicationTrackerEntryId),
    );
    const prev = prevSubmittedIdsRef.current;
    const newlySubmitted = [...submittedIds].filter((id) => !prev.has(id));
    prevSubmittedIdsRef.current = submittedIds;
    if (!submittedInitedRef.current) { submittedInitedRef.current = true; return; }
    if (newlySubmitted.length > 0) celebrate();
  }, [entries]);

  const handleStartProcess = () => {
    if (!profileId) return;
    triggerDailyCampaign.mutate({ enabled: true, dailyGoal: 0, triggerNow: true });
  };

  const handleReset = () => {
    if (isActive) stopAutopilot.mutate();
    clearScout.mutate();
    clearQueue.mutate();
    // Intentionally NOT clearing ledger — it's the dedup source of truth.
    // Applied job URLs stay on record to prevent re-applications for 30 days.
    setConfirmReset(false);
  };

  // Apply filters
  const companyQ = companySearch.trim().toLowerCase();
  const filterByCompany = <T extends { companyName: string }>(items: T[]) =>
    companyQ ? items.filter((i) => i.companyName.toLowerCase().includes(companyQ)) : items;

  const scoutedMatches = filterByCompany(
    matchFilter === 'all' ? allDiscovered
      : matchFilter === 'high' ? allDiscovered.filter((m) => m.matchScore >= 90)
      : matchFilter === 'medium' ? allDiscovered.filter((m) => m.matchScore >= 70 && m.matchScore < 90)
      : allDiscovered.filter((m) => m.matchScore < 70),
  );
  const queuedAll        = filterByCompany(allQueued);
  const applyingAll      = filterByCompany(allApplying);
  const filterByOrigin = (items: ApplicationTrackerEntry[]) =>
    originFilter === 'all'
      ? items
      : originFilter === 'MANUAL'
        ? items.filter((e) => e.applicationOrigin === 'MANUAL')
        : items.filter((e) => e.applicationOrigin !== 'MANUAL');

  const submittedEntries = filterByCompany(
    filterByOrigin(
      submittedClearedAt
        ? allSubmitted.filter((e) => {
            const ts = e.applicationSubmittedAtUtc ?? e.stageLastUpdatedAtUtc;
            return ts ? new Date(ts) > submittedClearedAt : false;
          })
        : allSubmitted,
    ),
  );
  const cappedJobs       = filterByCompany(allCappedJobs);

  const isFiltered = matchFilter !== 'all' || originFilter !== 'all' || !!companyQ;
  const filterLabel = companyQ
    ? `"${companyQ.length > 14 ? companyQ.slice(0, 14) + '…' : companyQ}"`
    : originFilter === 'MANUAL' ? 'Manual Only'
    : originFilter === 'AUTOPILOT' ? 'Autopilot Only'
    : matchFilter === 'high' ? '90%+ Match'
    : matchFilter === 'medium' ? '70–89%'
    : matchFilter === 'low' ? '<70% Match'
    : 'All Jobs';

  const MAX_SHOWN = 15;
  const totalJobs = scoutedMatches.length + queuedAll.length + cappedJobs.length + submittedEntries.length;

  return (
    <div className="lg:ml-60 p-4 sm:p-6">
     <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <DashboardHeader
        firstName={profiles?.[0]?.firstName}
        syncPending={runEmailSync.isPending}
        onSyncInbox={() =>
          runEmailSync.mutate(
            { candidateProfileId: profileId || undefined, lookbackDays: 14 },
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
                    message: `Inbox scanned (${res.scannedEmails} emails) — up to date`,
                    variant: 'default',
                  });
                }
              },
            },
          )
        }
      />

      {!agentTipDismissed && (
        <div
          className={cn(
            'mb-4 px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 text-xs',
            isDark
              ? 'bg-teal-500/10 border-teal-500/20 text-teal-100'
              : 'bg-teal-50/75 border-teal-200 text-teal-900',
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Bot size={14} className="text-teal-500 flex-shrink-0" />
            <p className="truncate sm:whitespace-normal">
              <strong>Agent Mode Ready:</strong> Run Zapply with Claude Code, Antigravity (AGY), Codex, or local Ollama so local models answer tough ATS questions and your agent can fix form issues via <code className="font-mono">AGENTS.md</code>.
            </p>
          </div>
          <button
            onClick={() => {
              setAgentTipDismissed(true);
              try { localStorage.setItem('zapply-agent-tip-dismissed', '1'); } catch { /* noop */ }
            }}
            className={cn('p-1 rounded-lg cursor-pointer flex-shrink-0', isDark ? 'text-teal-300 hover:bg-white/10' : 'text-teal-700 hover:bg-teal-100')}
            title="Dismiss tip"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Profile nudge — only show after profiles have loaded and genuinely none exists */}
      {!profilesLoading && !profileId && (
        <div
          className={cn('mb-5 p-4 rounded-2xl flex flex-wrap items-center gap-4', isDark ? 'glass border border-indigo-500/30' : 'border border-violet-200')}
          style={!isDark ? { background: 'linear-gradient(135deg,#ffffff,#f5f3ff)', boxShadow: '0 4px 16px rgba(109,40,217,0.08),inset 0 1px 0 rgba(255,255,255,1)' } : {}}
        >
          <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0', isDark ? 'bg-indigo-500/15' : 'bg-violet-100')}
            style={!isDark ? { boxShadow: '0 2px 8px rgba(109,40,217,0.12)' } : {}}
          >
            <User size={18} className={isDark ? 'text-indigo-400' : 'text-violet-600'} />
          </div>
          <div className="flex-1 min-w-0">
            <p className={cn('text-sm font-semibold', isDark ? 'text-white' : 'text-slate-800')}>Set up your profile to get started</p>
            <p className={cn('text-xs mt-0.5', isDark ? 'text-slate-400' : 'text-slate-500')}>Your profile powers job matching, form filling, and autopilot.</p>
          </div>
          <Button size="sm" onClick={openProfile}>Set up profile <ArrowRight size={12} /></Button>
        </div>
      )}

      {/* Application status + compact activity calendar */}
      <div className="flex flex-col md:flex-row gap-4 mb-5 items-stretch">
        <AutopilotStatusCard
          autopilot={autopilot}
          profileId={profileId}
          isRunning={isRunning}
          isPaused={isPaused}
          isActive={isActive}
          applyingActiveItem={applyingItems[0] ?? null}
          discoveredCount={allDiscovered.length}
          queueCount={allQueued.length}
          cappedCount={allCappedJobs.length}
          submittedCount={allSubmitted.length}
          jobsScanned={matchesResult?.totalJobsScanned ?? 0}
          onStart={handleStartProcess}
          onPause={() => pauseAutopilot.mutate()}
          onResume={() => resumeAutopilot.mutate()}
          onStop={() => stopAutopilot.mutate()}
          startPending={triggerDailyCampaign.isPending}
        />
        <ActivityCalendar entries={entries} />
      </div>

      {/* Grouped Screening Questions — Answer once, unblock many */}
      <UnblockQuestionsBanner groups={pendingQuestions} profileId={profileId} />

      {/* Job Board */}
      <div
        className={cn('overflow-hidden', isDark ? 'clay-panel-dark' : 'clay-panel')}
      >
        {/* Board header */}
        <div className={cn('flex items-center gap-3 px-5 py-4 border-b flex-wrap', isDark ? 'border-white/[0.06]' : 'border-slate-100')}>
          <LayoutGrid size={16} className={isDark ? 'text-slate-400' : 'text-violet-500'} />
          <span className={cn('text-base font-bold flex-1', isDark ? 'text-white' : 'text-slate-800')}>Job Board</span>

          {/* Reset button */}
          <div className="relative" ref={confirmResetRef}>
            {confirmReset ? (
              <div
                className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-xl', isDark ? 'bg-red-500/15 border border-red-500/30' : 'bg-red-50 border border-red-200')}
                style={!isDark ? { boxShadow: '0 2px 8px rgba(239,68,68,0.1),inset 0 1px 0 rgba(255,255,255,0.9)' } : {}}
              >
                <span className={cn('text-[11px] font-medium', isDark ? 'text-red-400' : 'text-red-700')}>Reset all data?</span>
                <button
                  onClick={handleReset}
                  className={cn('text-[11px] font-bold px-2 py-0.5 rounded-lg cursor-pointer transition-all', isDark ? 'text-red-300 hover:bg-red-500/20' : 'text-red-600 hover:bg-red-100')}
                >
                  Yes
                </button>
                <button
                  onClick={() => setConfirmReset(false)}
                  className={cn('text-[11px] px-1.5 py-0.5 rounded-lg cursor-pointer transition-all', isDark ? 'text-slate-500 hover:text-slate-300 hover:bg-white/5' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100')}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmReset(true)}
                disabled={totalJobs === 0}
                title="Reset all data to 0"
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed',
                  isDark
                    ? 'glass border-white/[0.08] text-slate-400 hover:text-red-400 hover:border-red-500/30'
                    : 'bg-white border border-slate-200 text-slate-500 hover:text-red-500 hover:border-red-200',
                )}
                style={!isDark ? { boxShadow: '0 2px 6px rgba(0,0,0,0.05),inset 0 1px 0 rgba(255,255,255,0.9)' } : {}}
              >
                <RotateCcw size={11} />
                Reset
              </button>
            )}
          </div>

          {/* Filter dropdown */}
          <div className="relative" ref={filterRef}>
            <button
              onClick={() => setFilterOpen((o) => !o)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer',
                isFiltered
                  ? isDark ? 'bg-indigo-500/20 border border-indigo-500/40 text-indigo-300' : 'bg-violet-50 border border-violet-300 text-violet-700'
                  : isDark ? 'glass border-white/[0.08] text-slate-400 hover:text-slate-200' : 'bg-white border border-slate-200 text-slate-500 hover:text-slate-700',
              )}
              style={!isDark && !isFiltered ? { boxShadow: '0 2px 6px rgba(0,0,0,0.05),inset 0 1px 0 rgba(255,255,255,0.9)' } : {}}
            >
              <Filter size={11} />
              {filterLabel}
              <ChevronDown size={11} className={cn('transition-transform', filterOpen && 'rotate-180')} />
            </button>

            {filterOpen && (
              <div
                className={cn('absolute right-0 top-full mt-2 w-64 rounded-2xl z-50 overflow-hidden', isDark ? 'bg-[#13132a] border border-white/[0.08]' : 'bg-white border border-slate-200')}
                style={!isDark ? { boxShadow: '0 16px 40px rgba(0,0,0,0.12),0 4px 12px rgba(0,0,0,0.06),inset 0 1px 0 rgba(255,255,255,1)' } : {}}
              >
                <div className="p-3 pb-2">
                  <p className={cn('text-[9px] font-bold uppercase tracking-widest mb-2', isDark ? 'text-slate-500' : 'text-slate-400')}>Match Score</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([['all','All'],['high','90%+ High'],['medium','70–89% Mid'],['low','<70% Low']] as [MatchFilter,string][]).map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => setMatchFilter(val)}
                        className={cn(
                          'px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-all cursor-pointer text-left',
                          matchFilter === val
                            ? isDark ? 'bg-indigo-500/25 text-indigo-300 border border-indigo-500/40' : 'bg-violet-600 text-white'
                            : isDark ? 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent' : 'text-slate-600 hover:text-slate-800 hover:bg-slate-50 border border-transparent',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={cn('mx-3', isDark ? 'border-t border-white/[0.06]' : 'border-t border-slate-100')} />

                <div className="p-3 pt-2">
                  <p className={cn('text-[9px] font-bold uppercase tracking-widest mb-2', isDark ? 'text-slate-500' : 'text-slate-400')}>Company</p>
                  <div className="relative">
                    <Search size={11} className={cn('absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none', isDark ? 'text-slate-500' : 'text-slate-400')} />
                    <input
                      type="text"
                      value={companySearch}
                      onChange={(e) => setCompanySearch(e.target.value)}
                      placeholder="Search company name…"
                      className={cn(
                        'w-full pl-7 pr-7 py-2 rounded-xl text-xs outline-none transition-all',
                        isDark
                          ? 'bg-white/5 border border-white/10 text-slate-200 placeholder:text-slate-600 focus:border-indigo-500/50'
                          : 'bg-slate-50 border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:border-violet-300',
                      )}
                    />
                    {companySearch && (
                      <button onClick={() => setCompanySearch('')} className={cn('absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer', isDark ? 'text-slate-500 hover:text-slate-300' : 'text-slate-400 hover:text-slate-600')}>
                        <X size={11} />
                      </button>
                    )}
                  </div>
                </div>

                <div className={cn('mx-3', isDark ? 'border-t border-white/[0.06]' : 'border-t border-slate-100')} />

                <div className="p-3 pt-2 pb-2">
                  <p className={cn('text-[9px] font-bold uppercase tracking-widest mb-2', isDark ? 'text-slate-500' : 'text-slate-400')}>Application Source</p>
                  <div className="grid grid-cols-3 gap-1">
                    {([['all', 'All'], ['AUTOPILOT', 'Auto'], ['MANUAL', 'Manual']] as const).map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => setOriginFilter(val)}
                        className={cn(
                          'px-2 py-1.5 rounded-xl text-[11px] font-medium transition-all cursor-pointer text-center',
                          originFilter === val
                            ? isDark ? 'bg-indigo-500/25 text-indigo-300 border border-indigo-500/40' : 'bg-violet-600 text-white'
                            : isDark ? 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent' : 'text-slate-600 hover:text-slate-800 hover:bg-slate-50 border border-transparent',
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {isFiltered && (
                  <div className="px-3 pb-3">
                    <button
                      onClick={() => { setMatchFilter('all'); setOriginFilter('all'); setCompanySearch(''); setFilterOpen(false); }}
                      className={cn('w-full text-[11px] font-medium py-1.5 rounded-xl cursor-pointer transition-all', isDark ? 'text-slate-500 hover:text-slate-300 hover:bg-white/5' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50')}
                    >
                      Clear all filters
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Kanban — columns: Discovered · Queued · Waiting for Cap Reset · Submitted */}
        <div
          className={cn('flex gap-3 p-4 pb-5 overflow-x-auto')}
          style={isDark ? { background: 'rgba(11,18,18,0.5)' } : { background: 'linear-gradient(135deg,#f0f7f5 0%,#eaf3f0 50%,#edf5f9 100%)' }}
        >

          {/* Discovered */}
          <KanbanColumn
            title="Discovered" count={scoutedMatches.length} dotCls="" dotColor="#7c3aed" variant="violet" columnId="discovered"
            actions={
              <div className="flex items-center gap-0.5">
                <button
                  onClick={() => qc.invalidateQueries({ queryKey: ['matches'] })}
                  disabled={!profileId}
                  className={cn('p-1 rounded-lg transition-all cursor-pointer disabled:opacity-40', isDark ? 'text-slate-600 hover:text-indigo-400 hover:bg-indigo-500/10' : 'text-slate-400 hover:text-violet-600 hover:bg-violet-100')}
                  title="Recalculate match scores">
                  <RotateCw size={11} />
                </button>
                <button onClick={() => refreshBoards.mutate()} disabled={refreshBoards.isPending}
                  className={cn('p-1 rounded-lg transition-all cursor-pointer disabled:opacity-40', isDark ? 'text-slate-600 hover:text-cyan-400 hover:bg-cyan-500/10' : 'text-slate-400 hover:text-violet-600 hover:bg-violet-100')}
                  title="Scout new jobs">
                  <RefreshCw size={11} className={refreshBoards.isPending ? 'animate-spin' : ''} />
                </button>
                {scoutedMatches.length > 0 && (
                  <button onClick={() => clearScout.mutate()} disabled={clearScout.isPending}
                    className={cn('p-1 rounded-lg transition-all cursor-pointer disabled:opacity-40', isDark ? 'text-slate-600 hover:text-red-400 hover:bg-red-500/10' : 'text-slate-400 hover:text-red-500 hover:bg-red-50')}
                    title="Clear">
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            }
            emptySlot={
              <KanbanEmpty icon={Search} title="No matches found"
                body="Hit the refresh button above to discover new job opportunities."
                iconCls={isDark ? 'bg-indigo-500/10 text-indigo-400' : 'bg-violet-100 text-violet-600'} />
            }
          >
            {(expandedCols.discovered ? scoutedMatches : scoutedMatches.slice(0, MAX_SHOWN)).map((m) => (
              <DraggableBoardCard key={m.jobListingId} card={matchToCard(m)}>
                <DiscoveredCard match={m} isOutgoing={animatingOutIds.has(m.jobListingId)} />
              </DraggableBoardCard>
            ))}
            {scoutedMatches.length > MAX_SHOWN && (
              <button
                onClick={() => toggleColExpand('discovered')}
                className={cn('text-[10px] font-semibold text-center py-1.5 rounded-lg cursor-pointer transition-colors', isDark ? 'text-indigo-300 hover:bg-white/[0.05]' : 'text-indigo-600 hover:bg-indigo-50')}
              >
                {expandedCols.discovered ? 'Show less' : `Show +${scoutedMatches.length - MAX_SHOWN} more`}
              </button>
            )}
          </KanbanColumn>

          {/* Queued — PENDING items only (ready for next batch run) */}
          <KanbanColumn
            title="Queued" count={queuedAll.length + (isRunning ? applyingAll.length : 0)}
            isEmpty={queuedAll.length === 0 && !(isRunning && applyingAll.length > 0)}
            dotCls="bg-amber-400" dotColor="" variant="amber" columnId="queued"
            actions={
              <div className="flex items-center gap-0.5">
                {!isActive ? (
                  <button onClick={handleStartProcess}
                    disabled={!profileId || triggerDailyCampaign.isPending}
                    className={cn('p-1 rounded-lg transition-all cursor-pointer disabled:opacity-40', isDark ? 'text-slate-600 hover:text-amber-400 hover:bg-amber-500/10' : 'text-slate-400 hover:text-amber-600 hover:bg-amber-100')}
                    title="Start scouting & applying">
                    <Play size={11} />
                  </button>
                ) : isRunning ? (
                  <button onClick={() => pauseAutopilot.mutate()}
                    className={cn('p-1 rounded-lg transition-all cursor-pointer', isDark ? 'text-slate-600 hover:text-amber-400 hover:bg-amber-500/10' : 'text-slate-400 hover:text-amber-600 hover:bg-amber-100')}
                    title="Pause">
                    <Pause size={11} />
                  </button>
                ) : (
                  <button onClick={() => resumeAutopilot.mutate()}
                    className={cn('p-1 rounded-lg transition-all cursor-pointer', isDark ? 'text-slate-600 hover:text-amber-400 hover:bg-amber-500/10' : 'text-slate-400 hover:text-amber-600 hover:bg-amber-100')}
                    title="Resume">
                    <Play size={11} />
                  </button>
                )}
                {pendingItems.length > 0 && (
                  <button onClick={() => clearQueue.mutate()} disabled={clearQueue.isPending}
                    className={cn('p-1 rounded-lg transition-all cursor-pointer disabled:opacity-40', isDark ? 'text-slate-600 hover:text-red-400 hover:bg-red-500/10' : 'text-slate-400 hover:text-red-500 hover:bg-red-50')}
                    title="Clear queue">
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            }
            emptySlot={
              <KanbanEmpty icon={Send} title="Nothing queued"
                body="Start Autopilot to load a batch of jobs ready to apply."
                iconCls={isDark ? 'bg-amber-500/10 text-amber-400' : 'bg-amber-100 text-amber-500'} />
            }
          >
            {/* Actively filling: shown at top while running */}
            {isRunning && applyingAll.map((item) => (
              <ApplyingCard key={item.vigilQueueItemId} item={item} />
            ))}
            {queuedAll.slice(0, MAX_SHOWN).map((item, idx) => (
              <DraggableBoardCard key={item.vigilQueueItemId} card={queueItemToCard(item)}>
                <ApplyingCard item={item}
                  isNew={animatingInIds.has(item.vigilQueueItemId)}
                  staggerIndex={idx}
                />
              </DraggableBoardCard>
            ))}
            {queuedAll.length > MAX_SHOWN && (
              <p className={cn('text-[10px] text-center py-2', isDark ? 'text-slate-600' : 'text-slate-400')}>+{queuedAll.length - MAX_SHOWN} more…</p>
            )}
          </KanbanColumn>

          {/* Waiting for Cap Reset */}
          <KanbanColumn
            title="Waiting for Cap Reset" count={cappedJobs.length} columnId="capped"
            dotCls="bg-orange-400" dotColor="" variant="orange"
            actions={columnClearBtn('Waiting for Cap Reset', cappedJobs.map((j) => ({ kind: 'deferred' as const, id: j.deferredJobId })))}
            emptySlot={
              <KanbanEmpty icon={CalendarClock} title="Nothing waiting"
                body="Jobs at companies you've hit the daily cap for wait here, then requeue automatically when the cap resets."
                iconCls={isDark ? 'bg-orange-500/10 text-orange-400' : 'bg-orange-100 text-orange-500'} />
            }
          >
            {(expandedCols.capped ? cappedJobs : cappedJobs.slice(0, MAX_SHOWN)).map((j) => (
              <DraggableBoardCard key={j.deferredJobId} card={deferredToCard(j, 'capped')}>
                <DeferredCard job={j} />
              </DraggableBoardCard>
            ))}
            {cappedJobs.length > MAX_SHOWN && (
              <button
                onClick={() => toggleColExpand('capped')}
                className={cn('text-[10px] font-semibold text-center py-1.5 rounded-lg cursor-pointer transition-colors', isDark ? 'text-orange-300 hover:bg-white/[0.05]' : 'text-orange-600 hover:bg-orange-50')}
              >
                {expandedCols.capped ? 'Show less' : `Show +${cappedJobs.length - MAX_SHOWN} more`}
              </button>
            )}
          </KanbanColumn>

          {/* Submitted — last column */}
          <KanbanColumn
            title="Submitted" count={allSubmitted.length} dotCls="bg-emerald-400" dotColor="" variant="emerald" columnId="submitted"
            isEmpty={submittedEntries.length === 0}
            actions={
              allSubmitted.length > 0 ? (
                <button onClick={() => setSubmittedClearedAt(new Date())}
                  className={cn('p-1 rounded-lg transition-all cursor-pointer', isDark ? 'text-slate-600 hover:text-red-400 hover:bg-red-500/10' : 'text-slate-400 hover:text-red-500 hover:bg-red-50')}
                  title="Clear board — new submissions will appear automatically">
                  <Trash2 size={11} />
                </button>
              ) : undefined
            }
            emptySlot={
              <KanbanEmpty icon={CheckCircle2} title="No applications submitted"
                body="Submitted applications will appear here."
                iconCls={isDark ? 'bg-emerald-500/10 text-emerald-400' : 'bg-emerald-100 text-emerald-500'} />
            }
          >
            {submittedEntries.length > 0
              ? submittedEntries.slice(0, MAX_SHOWN).map((e) => (
                  <DraggableBoardCard key={e.applicationTrackerEntryId} card={entryToCard(e)}>
                    <SubmittedCard entry={e} isNew={flashSuccessIds.has(e.applicationTrackerEntryId)} />
                  </DraggableBoardCard>
                ))
              : null}
            {submittedEntries.length > MAX_SHOWN ? (
              <p className={cn('text-[10px] text-center py-2', isDark ? 'text-slate-600' : 'text-slate-400')}>+{submittedEntries.length - MAX_SHOWN} more…</p>
            ) : null}
          </KanbanColumn>

        </div>
      </div>

      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.16,1,0.3,1)' }}>
        {activeCard ? (
          <div
            className={cn('card-overlay rounded-xl p-3 min-w-[190px] border', isDark ? 'bg-[#15152a] border-indigo-500/40 text-slate-100' : 'bg-white border-violet-300 text-slate-800')}
          >
            <p className="text-xs font-semibold leading-tight truncate">{activeCard.title}</p>
            <p className={cn('text-[10px] mt-0.5 truncate', isDark ? 'text-slate-400' : 'text-slate-400')}>{activeCard.company}</p>
          </div>
        ) : null}
      </DragOverlay>
     </DndContext>
    </div>
  );
}
