import { useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gauge,
  List,
  Pause,
  Play,
  RotateCw,
  Settings,
  Square,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  useAutopilotStatus,
  useClearQueue,
  useDeleteQueueItem,
  usePauseAutopilot,
  usePilotRuns,
  useProfiles,
  useRequeueItem,
  useResumeAutopilot,
  useStopAutopilot,
  useTriggerDailyCampaign,
  useUpdateVigilSettings,
  useVigilQueue,
  useVigilSettings,
} from '../api/hooks';
import { PageShell, TopBar, EmptyState } from '../components/layout/Sidebar';
import { Button } from '../components/ui/Button';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Input } from '../components/ui/Input';
import { CompanyAvatar } from '../components/ui/CompanyAvatar';
import { useTC } from '../lib/tc';
import { useToast } from '../lib/toast';
import { AutoApplyRole, AutopilotState, VigilQueueItemStatus } from '../types';
import { cn, formatRelative } from '../lib/utils';

const ROLE_LABELS: Record<AutoApplyRole, string> = {
  [AutoApplyRole.SoftwareEngineer]: 'Software Eng',
  [AutoApplyRole.ProductManager]: 'Product Mgr',
  [AutoApplyRole.Designer]: 'Designer',
  [AutoApplyRole.DataScientist]: 'Data Scientist',
  [AutoApplyRole.DevOps]: 'DevOps',
  [AutoApplyRole.DataEngineer]: 'Data Eng',
  [AutoApplyRole.MachineLearning]: 'ML Engineer',
  [AutoApplyRole.Other]: 'Other',
};

const STATUS_CONFIG: Record<
  VigilQueueItemStatus,
  { label: string; variant: 'default' | 'success' | 'warning' | 'error' | 'info' | 'purple' | 'cyan' }
> = {
  [VigilQueueItemStatus.Pending]: { label: 'Pending', variant: 'default' },
  [VigilQueueItemStatus.Applying]: { label: 'Applying', variant: 'cyan' },
  [VigilQueueItemStatus.Applied]: { label: 'Applied', variant: 'success' },
  [VigilQueueItemStatus.Failed]: { label: 'Failed', variant: 'error' },
  [VigilQueueItemStatus.Skipped]: { label: 'Skipped', variant: 'warning' },
};

export function Autopilot() {
  const tc = useTC();
  const toast = useToast();
  const { data: profiles } = useProfiles();
  const profileId = profiles?.[0]?.candidateProfileId ?? '';
  const { data: autopilot } = useAutopilotStatus();
  const { data: settings } = useVigilSettings();
  const { data: queue = [] } = useVigilQueue();
  const { data: runs = [] } = usePilotRuns();

  const updateSettings = useUpdateVigilSettings();
  const clearQueue = useClearQueue();
  const deleteQueueItem = useDeleteQueueItem();
  const requeueItem = useRequeueItem();
  const triggerDailyCampaign = useTriggerDailyCampaign();
  const pauseAutopilot = usePauseAutopilot();
  const resumeAutopilot = useResumeAutopilot();
  const stopAutopilot = useStopAutopilot();

  const [tab, setTab] = useState<'overview' | 'queue' | 'runs' | 'settings'>('overview');
  const [settingsForm, setSettingsForm] = useState<typeof settings | null>(null);
  const editingSettings = settingsForm ?? settings;

  const isRunning = autopilot?.state === AutopilotState.Running;
  const isPaused = autopilot?.state === AutopilotState.Paused;
  const isActive = isRunning || isPaused;

  const pending = queue.filter((q) => q.status === VigilQueueItemStatus.Pending).length;
  const applied = queue.filter((q) => q.status === VigilQueueItemStatus.Applied).length;
  const failedItems = queue.filter((q) => q.status === VigilQueueItemStatus.Failed);
  const applyingItem = queue.find((q) => q.status === VigilQueueItemStatus.Applying);

  const handleRetryAllFailed = () => {
    failedItems.forEach((f) => requeueItem.mutate(f.vigilQueueItemId));
    toast({ message: `Requeued ${failedItems.length} failed job${failedItems.length === 1 ? '' : 's'}`, variant: 'success' });
  };

  return (
    <PageShell>
      <TopBar
        title="Autopilot"
        subtitle="Control automated batch execution, monitor live runs, and tune safety guardrails"
      />

      {/* Status Hero */}
      <Card
        className={cn(
          'mb-6 transition-all',
          isRunning && (tc.d ? 'ring-1 ring-emerald-500/40 shadow-xl shadow-emerald-500/10' : 'ring-1 ring-emerald-300 shadow-lg shadow-emerald-500/10'),
        )}
        glow={isRunning}
      >
        <div className="flex flex-wrap items-center gap-6">
          {/* 2.5D Clay Autopilot Mascot */}
          <div
            className={cn(
              'w-20 h-20 rounded-[22px] flex items-center justify-center flex-shrink-0 overflow-hidden bg-white p-1.5',
              isRunning
                ? 'ring-2 ring-emerald-400 shadow-[0_12px_28px_rgba(16,185,129,0.35)] animate-float'
                : 'shadow-[0_10px_24px_rgba(79,70,229,0.18),inset_0_2px_0_rgba(255,255,255,1)]',
            )}
          >
            <img
              src="/clay/autopilot.png"
              alt="Autopilot"
              className="w-full h-full object-contain"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>

          <div className="flex-1 min-w-[200px]">
            <div className="flex items-center gap-2.5 mb-1">
              <h2 className={cn('text-xl font-bold font-display', tc.t1)}>
                {isRunning ? 'Autopilot Active' : isPaused ? 'Session Paused' : 'Engine Ready'}
              </h2>
              <Badge variant={isRunning ? 'success' : isPaused ? 'warning' : 'default'} dot>
                {isRunning ? 'Running' : isPaused ? 'Paused' : autopilot?.state ?? 'Idle'}
              </Badge>
            </div>
            {autopilot?.startedAtUtc && isActive && (
              <p className={cn('text-xs', tc.t4)}>Started {formatRelative(autopilot.startedAtUtc)}</p>
            )}
            {applyingItem ? (
              <div className="flex items-center gap-2 mt-2">
                <CompanyAvatar name={applyingItem.companyName} size={22} />
                <span className={cn('text-xs font-medium truncate', tc.sky)}>
                  Filling: {applyingItem.companyName} — {applyingItem.jobTitle}
                </span>
              </div>
            ) : (
              <p className={cn('text-xs mt-1', tc.t4)}>
                {pending > 0
                  ? `${pending} job${pending === 1 ? '' : 's'} queued and ready to run`
                  : 'Click Start to scout all job boards and apply automatically'}
              </p>
            )}
          </div>

          {/* Live counters */}
          <div className="flex gap-5">
            {[
              { label: 'Applied', value: autopilot?.successCount ?? 0, color: tc.mint },
              { label: 'Failed', value: autopilot?.failCount ?? 0, color: tc.d ? 'text-red-400' : 'text-red-600' },
              { label: 'Runs', value: autopilot?.runsSinceStart ?? 0, color: tc.t1 },
            ].map((s) => (
              <div key={s.label} className="text-center">
                <p className={cn('text-2xl font-bold font-mono-num', s.color)}>{s.value}</p>
                <p className={cn('text-[11px] mt-0.5', tc.t4)}>{s.label}</p>
              </div>
            ))}
          </div>

          {/* Controls */}
          <div className="flex items-center gap-2">
            {!isActive ? (
              <Button
                size="lg"
                disabled={!profileId || triggerDailyCampaign.isPending}
                loading={triggerDailyCampaign.isPending}
                onClick={() => triggerDailyCampaign.mutate({ enabled: true, dailyGoal: 0, triggerNow: true })}
              >
                <Play size={15} /> Start Scouting &amp; Applying
              </Button>
            ) : isRunning ? (
              <Button variant="secondary" size="lg" loading={pauseAutopilot.isPending} onClick={() => pauseAutopilot.mutate()}>
                <Pause size={15} /> Pause
              </Button>
            ) : (
              <Button size="lg" loading={resumeAutopilot.isPending} onClick={() => resumeAutopilot.mutate()}>
                <Play size={15} /> Resume
              </Button>
            )}
            {isActive && (
              <Button variant="danger" size="lg" loading={stopAutopilot.isPending} onClick={() => stopAutopilot.mutate()}>
                <Square size={13} /> Stop
              </Button>
            )}
          </div>
        </div>

        {/* Notices */}
        {settings && !settings.enabled && (
          <div
            className={cn(
              'mt-4 px-4 py-2.5 rounded-xl border flex items-center gap-2 text-xs font-medium',
              tc.d ? 'bg-amber-500/10 border-amber-500/25 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-800',
            )}
          >
            <Zap size={14} /> Autopilot is currently disabled. Enable it in Settings to run batches.
          </div>
        )}
      </Card>

      {/* Tabs */}
      <div className={cn('inline-flex gap-1 mb-6 overflow-x-auto max-w-full', tc.tabBar)}>
        {[
          { id: 'overview', label: 'Overview', icon: Gauge },
          { id: 'queue', label: `Queue (${queue.length})`, icon: List },
          { id: 'runs', label: `Run History (${runs.length})`, icon: Activity },
          { id: 'settings', label: 'Settings', icon: Settings },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id as typeof tab)}
            className={cn(
              'flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs transition-all cursor-pointer whitespace-nowrap',
              tab === id ? tc.tabActive : tc.tabInactive,
            )}
          >
            <Icon size={13} /> {label}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { label: 'Queued Pending', value: pending, color: tc.purple, bg: tc.iconPurple, icon: Clock },
            { label: 'Applied in Queue', value: applied, color: tc.mint, bg: tc.iconMint, icon: CheckCircle2 },
            { label: 'Failed / Needs Retry', value: failedItems.length, color: tc.d ? 'text-red-400' : 'text-red-600', bg: tc.d ? 'bg-red-500/15' : 'bg-red-100', icon: AlertCircle },
          ].map((s) => (
            <Card key={s.label}>
              <div className="flex items-center gap-4">
                <div className={cn('w-12 h-12 rounded-xl flex items-center justify-center', s.bg)}>
                  <s.icon size={20} className={s.color} />
                </div>
                <div>
                  <p className={cn('text-3xl font-bold font-mono-num', s.color)}>{s.value}</p>
                  <p className={cn('text-xs mt-0.5', tc.t4)}>{s.label}</p>
                </div>
              </div>
            </Card>
          ))}

          {settings && (
            <Card className="sm:col-span-3">
              <CardHeader>
                <CardTitle>Active Guardrails &amp; Schedule</CardTitle>
                <Button variant="secondary" size="sm" onClick={() => setTab('settings')}>
                  <Settings size={12} /> Configure
                </Button>
              </CardHeader>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <p className={cn('text-[11px] uppercase tracking-wider font-semibold mb-1', tc.t4)}>Night Window</p>
                  <p className={cn('text-sm font-semibold font-mono-num', tc.t1)}>
                    {settings.nightStartHour}:00 – {settings.nightEndHour}:00
                  </p>
                </div>
                <div>
                  <p className={cn('text-[11px] uppercase tracking-wider font-semibold mb-1', tc.t4)}>Min Fit Score</p>
                  <p className={cn('text-sm font-semibold font-mono-num', tc.t1)}>{settings.minFitScore}%+</p>
                </div>
                <div>
                  <p className={cn('text-[11px] uppercase tracking-wider font-semibold mb-1', tc.t4)}>Enabled Roles</p>
                  <div className="flex flex-wrap gap-1">
                    {settings.enabledRoles.map((r) => (
                      <Badge key={r} variant="purple" className="text-[10px]">
                        {ROLE_LABELS[r]}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Queue Tab */}
      {tab === 'queue' && (
        <div>
          <div className="flex justify-end gap-2 mb-4">
            {failedItems.length > 0 && (
              <Button variant="secondary" size="sm" onClick={handleRetryAllFailed}>
                <RotateCw size={12} /> Retry All Failed ({failedItems.length})
              </Button>
            )}
            {queue.length > 0 && (
              <Button variant="danger" size="sm" loading={clearQueue.isPending} onClick={() => clearQueue.mutate()}>
                <Trash2 size={12} /> Clear Queue
              </Button>
            )}
          </div>
          {queue.length === 0 ? (
            <EmptyState
              icon={List}
              title="Queue is empty"
              body="Queue jobs from the Dashboard or Jobs page to run them through Autopilot."
            />
          ) : (
            <div className="space-y-2.5">
              {queue.map((item) => {
                const sc = STATUS_CONFIG[item.status];
                return (
                  <div key={item.vigilQueueItemId} className={cn('p-4 rounded-2xl flex items-start gap-3', tc.card)}>
                    <CompanyAvatar name={item.companyName} size={38} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className={cn('text-sm font-semibold truncate', tc.t1)}>{item.jobTitle}</p>
                        <Badge variant={sc.variant} className="text-[10px] flex-shrink-0">
                          {sc.label}
                        </Badge>
                        {item.profileLabel && (
                          <Badge
                            variant={
                              item.profileLabel === 'AI'
                                ? 'purple'
                                : item.profileLabel === 'NewGrad'
                                  ? 'cyan'
                                  : item.profileLabel === 'SDE'
                                    ? 'info'
                                    : 'default'
                            }
                            className="text-[10px] flex-shrink-0"
                          >
                            {item.profileLabel}
                          </Badge>
                        )}
                      </div>
                      <p className={cn('text-xs font-medium mt-0.5', tc.purple)}>{item.companyName}</p>
                      <div className={cn('flex flex-wrap gap-3 mt-1.5 text-xs', tc.t4)}>
                        <span>Queued {formatRelative(item.enqueuedAtUtc)}</span>
                        {item.fitScore !== null && <span className="font-mono-num">Match: {item.fitScore}%</span>}
                        {item.skipReason && (
                          <span className={tc.d ? 'text-red-400' : 'text-red-600'}>⚠ {item.skipReason}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {item.status === VigilQueueItemStatus.Applying && (
                        <div className="w-5 h-5 rounded-full border-2 border-cyan-500/30 border-t-cyan-500 animate-spin" />
                      )}
                      {item.status === VigilQueueItemStatus.Failed && (
                        <button
                          onClick={() => requeueItem.mutate(item.vigilQueueItemId)}
                          className={cn(
                            'p-1.5 rounded-lg transition-all cursor-pointer',
                            tc.d ? 'text-indigo-400 hover:bg-indigo-500/15' : 'text-indigo-600 hover:bg-indigo-50',
                          )}
                          title="Retry item"
                        >
                          <RotateCw size={14} />
                        </button>
                      )}
                      <a
                        href={item.applyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          'p-1.5 rounded-lg transition-all',
                          tc.d ? 'text-slate-400 hover:text-slate-100 hover:bg-white/5' : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100',
                        )}
                        title="Open application link"
                      >
                        <ExternalLink size={14} />
                      </a>
                      <button
                        onClick={() => deleteQueueItem.mutate(item.vigilQueueItemId)}
                        disabled={deleteQueueItem.isPending || item.status === VigilQueueItemStatus.Applying}
                        className={cn(
                          'p-1.5 rounded-lg transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                          tc.d ? 'text-slate-500 hover:text-red-400 hover:bg-red-500/10' : 'text-slate-400 hover:text-red-600 hover:bg-red-50',
                        )}
                        title="Delete from queue"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Run History Tab */}
      {tab === 'runs' && (
        runs.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="No automation runs recorded yet"
            body="Live Playwright run telemetry, durations, and unanswered field diagnostics will appear here."
          />
        ) : (
          <div className={cn('overflow-x-auto', tc.tableCard)}>
            <table className="w-full text-sm">
              <thead>
                <tr className={cn('border-b', tc.d ? 'border-white/[0.07]' : 'border-slate-100')}>
                  {['Run ID', 'Status', 'Unanswered Fields', 'Duration', 'Started', 'Diagnostics'].map((h) => (
                    <th key={h} className={cn('text-left px-4 py-3 text-[11px] font-bold uppercase tracking-wider', tc.tableHeader)}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...runs].reverse().slice(0, 40).map((run, idx) => {
                  const unansweredCount = (run.fieldsUnanswered ?? []).filter((f) => f.required).length;
                  const statusVariant =
                    run.status === 'SUBMITTED' || run.status === 'COMPLETED'
                      ? 'success'
                      : run.status === 'FAILED'
                        ? 'error'
                        : run.status === 'NEEDS_REVIEW'
                          ? 'warning'
                          : 'cyan';
                  return (
                    <tr key={run.pilotRunId} className={cn(tc.tableRow, idx === runs.length - 1 && 'border-0')}>
                      <td className={cn('px-4 py-3 font-mono-num text-xs', tc.t2)}>
                        {run.pilotRunId.slice(0, 12)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={statusVariant} className="text-[10px]">
                          {run.status}
                        </Badge>
                      </td>
                      <td className={cn('px-4 py-3 text-xs font-mono-num', unansweredCount > 0 ? tc.amber : tc.t4)}>
                        {unansweredCount > 0 ? `${unansweredCount} required` : '0'}
                      </td>
                      <td className={cn('px-4 py-3 text-xs font-mono-num', tc.t4)}>
                        {run.durationMs ? `${(run.durationMs / 1000).toFixed(1)}s` : '—'}
                      </td>
                      <td className={cn('px-4 py-3 text-xs', tc.t4)}>{formatRelative(run.startedAtUtc)}</td>
                      <td className={cn('px-4 py-3 text-xs max-w-xs truncate', run.errorMessage ? (tc.d ? 'text-red-400' : 'text-red-600') : tc.t5)}>
                        {run.errorMessage ?? 'Clean execution'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Settings Tab */}
      {tab === 'settings' && editingSettings && (
        <Card>
          <CardHeader>
            <CardTitle>
              <Settings size={14} className="inline mr-2 opacity-70" />
              Autopilot Guardrails &amp; Schedule
            </CardTitle>
            <Button
              size="sm"
              loading={updateSettings.isPending}
              onClick={() =>
                updateSettings.mutate(editingSettings, {
                  onSuccess: () => {
                    setSettingsForm(null);
                    toast({ message: 'Autopilot settings saved', variant: 'success' });
                  },
                })
              }
            >
              Save Changes
            </Button>
          </CardHeader>
          <div className="space-y-6">
            {/* Enable toggle */}
            <div
              className={cn(
                'flex items-center justify-between rounded-xl px-4 py-3.5 border',
                tc.d ? 'bg-white/[0.03] border-white/[0.08]' : 'bg-slate-50 border-slate-200/80',
              )}
            >
              <div>
                <p className={cn('text-sm font-semibold', tc.t1)}>Enable Autopilot</p>
                <p className={cn('text-xs mt-0.5', tc.t4)}>Allow continuous automated scouting &amp; applying</p>
              </div>
              <button
                onClick={() =>
                  setSettingsForm((p) => ({ ...(p ?? editingSettings), enabled: !editingSettings.enabled }))
                }
                className={cn(
                  'w-12 h-6 rounded-full transition-all cursor-pointer relative',
                  editingSettings.enabled ? 'bg-indigo-600' : tc.d ? 'bg-white/15' : 'bg-slate-300',
                )}
              >
                <span
                  className={cn(
                    'absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all',
                    editingSettings.enabled ? 'left-6' : 'left-0.5',
                  )}
                />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Min Fit Score"
                type="number"
                value={String(editingSettings.minFitScore)}
                hint="Only apply to jobs scoring this or higher"
                onChange={(e) =>
                  setSettingsForm((p) => ({ ...(p ?? editingSettings), minFitScore: Number(e.target.value) }))
                }
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  label="Night Start (24h)"
                  type="number"
                  value={String(editingSettings.nightStartHour)}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...(p ?? editingSettings), nightStartHour: Number(e.target.value) }))
                  }
                />
                <Input
                  label="Night End (24h)"
                  type="number"
                  value={String(editingSettings.nightEndHour)}
                  onChange={(e) =>
                    setSettingsForm((p) => ({ ...(p ?? editingSettings), nightEndHour: Number(e.target.value) }))
                  }
                />
              </div>
            </div>

            {/* Role selector */}
            <div>
              <label className={cn('text-xs font-semibold uppercase tracking-wide mb-3 block', tc.t4)}>
                Enabled Roles
              </label>
              <div className="flex flex-wrap gap-2">
                {Object.values(AutoApplyRole).map((role) => {
                  const enabled = editingSettings.enabledRoles.includes(role);
                  return (
                    <button
                      key={role}
                      onClick={() =>
                        setSettingsForm((p) => {
                          const base = p ?? editingSettings;
                          return {
                            ...base,
                            enabledRoles: enabled
                              ? base.enabledRoles.filter((r) => r !== role)
                              : [...base.enabledRoles, role],
                          };
                        })
                      }
                      className={cn(
                        'px-3 py-1.5 rounded-xl text-xs border transition-all cursor-pointer',
                        enabled ? tc.filterActive : tc.filterInactive,
                      )}
                    >
                      {ROLE_LABELS[role]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>
      )}
    </PageShell>
  );
}
