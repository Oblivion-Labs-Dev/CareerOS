import { useState } from 'react';
import {
  Award, Bot, CheckCircle2, MailCheck,
  XCircle, Clock3, CalendarDays, Hand,
} from 'lucide-react';
import {
  PieChart, Pie, Cell,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  AreaChart, Area,
  RadarChart, Radar, PolarGrid, PolarAngleAxis,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Legend,
  ReferenceLine,
} from 'recharts';
import { useProfiles, useLedgerEntries, useMatches } from '../api/hooks';
import { TopBar, LoadingSpinner } from '../components/layout/Sidebar';
import { useTC } from '../lib/tc';
import { ApplicationLifecycleStage, type ApplicationTrackerEntry, type CompassMatch } from '../types';
import { cn } from '../lib/utils';

// Convert any UTC ISO string or Date to a YYYY-MM-DD key in LOCAL time
const localDateKey = (raw: string | Date): string => {
  const d = raw instanceof Date ? raw : new Date(raw);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// ── Shared card wrapper ───────────────────────────────────────────────────────

function ChartCard({ title, sub, children, className }: {
  title: string; sub?: string; children: React.ReactNode; className?: string;
}) {
  const tc = useTC();
  return (
    <div className={cn('p-5 flex flex-col gap-3', tc.card, className)}>
      <div>
        <span className={cn('text-[10px] font-bold uppercase tracking-widest', tc.t4)}>{title}</span>
        {sub && <p className={cn('text-[10px] mt-0.5', tc.t5)}>{sub}</p>}
      </div>
      {children}
    </div>
  );
}

function Empty({ label }: { label?: string }) {
  const tc = useTC();
  return (
    <div className="flex items-center justify-center py-10">
      <p className={cn('text-xs', tc.t5)}>{label ?? 'No data yet'}</p>
    </div>
  );
}

// ── Stat card ─────────────────────────────────────────────────────────────────

function StatCard({ label, value, sub, cardCls, valueCls, iconCls, icon: Icon }: {
  label: string; value: string | number; sub?: string;
  cardCls: string; valueCls: string; iconCls: string; icon: React.ElementType;
}) {
  const tc = useTC();
  return (
    <div className={cn('flex flex-col gap-2 p-4', cardCls)}>
      <div className="flex items-center justify-between gap-2">
        <span className={cn('text-[10px] font-semibold uppercase tracking-widest leading-tight', tc.t4)}>{label}</span>
        <div className={cn('w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0', iconCls)}>
          <Icon size={12} className={valueCls} />
        </div>
      </div>
      <span className={cn('text-3xl font-bold tabular-nums leading-none', valueCls)}>{value}</span>
      {sub && <span className={cn('text-[11px] leading-tight', tc.t5)}>{sub}</span>}
    </div>
  );
}

// ── 1. All-Time Cumulative Total (Area + Line) ───────────────────────────────

function CumulativeLineChart({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();

  const sorted = [...entries]
    .filter((e) => e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc)
    .sort((a, b) => {
      const ta = (a.applicationSubmittedAtUtc ?? a.submitAttemptedAtUtc ?? a.createdAtUtc)!;
      const tb = (b.applicationSubmittedAtUtc ?? b.submitAttemptedAtUtc ?? b.createdAtUtc)!;
      return ta.localeCompare(tb);
    });

  if (sorted.length === 0) return <Empty />;

  const dateMap = new Map<string, number>();
  sorted.forEach((e) => {
    const ds = localDateKey((e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc)!);
    dateMap.set(ds, (dateMap.get(ds) ?? 0) + 1);
  });

  let running = 0;
  const data = Array.from(dateMap.entries()).map(([date, count]) => {
    running += count;
    const d = new Date(`${date}T12:00:00`);
    return {
      date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }),
      daily: count,
      total: running,
    };
  });

  return (
    <div style={{ height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
          <defs>
            <linearGradient id="area-cumul-total" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#06b6d4" stopOpacity={tc.d ? 0.38 : 0.28} />
              <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={tc.d ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'} vertical={false} />
          <XAxis dataKey="date" tick={{ fontSize: 10, fill: tc.d ? '#64748b' : '#64748b' }} axisLine={false} tickLine={false}
            interval={Math.max(0, Math.floor(data.length / 8) - 1)} />
          <YAxis tick={{ fontSize: 10, fill: tc.d ? '#64748b' : '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
          <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} />
          <Area type="monotone" dataKey="total" name="Cumulative Total" stroke="#06b6d4" strokeWidth={2.5}
            fill="url(#area-cumul-total)" dot={false} activeDot={{ r: 5, fill: '#06b6d4' }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── 1b. Monthly Applications Bar Chart (All-Time) ────────────────────────────

function MonthlyBarChart({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();

  const monthMap = new Map<string, number>();
  entries.forEach((e) => {
    const raw = e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc;
    if (!raw) return;
    const d = new Date(raw);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthMap.set(key, (monthMap.get(key) ?? 0) + 1);
  });

  if (monthMap.size === 0) return <Empty />;

  const data = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, apps]) => {
      const [y, m] = key.split('-').map(Number);
      const label = new Date(y, m - 1, 15).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
      return { month: label, apps };
    });

  return (
    <div style={{ height: 220 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={tc.d ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'} vertical={false} />
          <XAxis dataKey="month" tick={{ fontSize: 10, fill: tc.d ? '#64748b' : '#64748b' }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 10, fill: tc.d ? '#64748b' : '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
          <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} />
          <Bar dataKey="apps" name="Applications" fill="#10b981" radius={[8, 8, 0, 0]} maxBarSize={56} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── 1c. Weekly Applications Bar Chart (All-Time) ─────────────────────────────

function WeeklyBarChart({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();

  const weekMap = new Map<string, number>();
  entries.forEach((e) => {
    const raw = e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc;
    if (!raw) return;
    const d = new Date(raw);
    // Monday of that week in local time
    const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
    const key = localDateKey(mon);
    weekMap.set(key, (weekMap.get(key) ?? 0) + 1);
  });

  if (weekMap.size === 0) return <Empty />;

  const data = Array.from(weekMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, apps]) => {
      const d = new Date(`${key}T12:00:00`);
      return {
        week: `Wk ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
        apps,
      };
    });

  return (
    <div style={{ height: 220 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={tc.d ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'} vertical={false} />
          <XAxis dataKey="week" tick={{ fontSize: 10, fill: tc.d ? '#64748b' : '#64748b' }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 10, fill: tc.d ? '#64748b' : '#64748b' }} axisLine={false} tickLine={false} allowDecimals={false} />
          <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} />
          <Bar dataKey="apps" name="Applications" fill="#8b5cf6" radius={[8, 8, 0, 0]} maxBarSize={42} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── 2. Daily applications — area chart ───────────────────────────────────────

function DailyAreaChart({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();

  const dateMap = new Map<string, number>();
  entries.forEach((e) => {
    const raw = e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc;
    if (!raw) return;
    const ds = localDateKey(raw);
    dateMap.set(ds, (dateMap.get(ds) ?? 0) + 1);
  });

  const data = Array.from({ length: 60 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (59 - i));
    const ds = localDateKey(d);
    return {
      date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      apps: dateMap.get(ds) ?? 0,
    };
  });

  if (!data.some((d) => d.apps > 0)) return <Empty />;

  const avg = Math.round(data.reduce((s, d) => s + d.apps, 0) / data.filter((d) => d.apps > 0).length);

  return (
    <div style={{ height: 200 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="area-apps" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%"  stopColor="#7c3aed" stopOpacity={tc.d ? 0.35 : 0.25} />
              <stop offset="95%" stopColor="#7c3aed" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={tc.d ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'} vertical={false} />
          <XAxis dataKey="date" tick={{ fontSize: 9, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false}
            interval={Math.floor(data.length / 6)} />
          <YAxis tick={{ fontSize: 9, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
          <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} />
          <ReferenceLine y={avg} stroke={tc.d ? 'rgba(99,102,241,0.4)' : 'rgba(124,58,237,0.3)'}
            strokeDasharray="4 4" label={{ value: `avg ${avg}`, fontSize: 9, fill: tc.d ? '#6366f1' : '#7c3aed', position: 'right' }} />
          <Area type="monotone" dataKey="apps" name="Applications" stroke="#7c3aed" strokeWidth={1.5}
            fill="url(#area-apps)" dot={false} activeDot={{ r: 4, fill: '#7c3aed' }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── 3. Stage donut ────────────────────────────────────────────────────────────

const HIDDEN_STAGES = new Set<ApplicationLifecycleStage>([
  ApplicationLifecycleStage.NeedsReview,
  ApplicationLifecycleStage.SubmissionUnknown,
  ApplicationLifecycleStage.Ineligible,
]);

const CONFIRMED_SENT_STAGES = new Set<ApplicationLifecycleStage>([
  ApplicationLifecycleStage.Submitted,
  ApplicationLifecycleStage.AcknowledgedByEmployer,
  ApplicationLifecycleStage.InterviewScheduled,
  ApplicationLifecycleStage.OfferReceived,
  ApplicationLifecycleStage.Rejected,
]);

const STAGE_CFG = [
  { key: ApplicationLifecycleStage.Submitted,              label: 'Submitted',     color: '#34d399' },
  { key: ApplicationLifecycleStage.AcknowledgedByEmployer, label: 'Acknowledged',  color: '#818cf8' },
  { key: ApplicationLifecycleStage.InterviewScheduled,     label: 'Interview',     color: '#06b6d4' },
  { key: ApplicationLifecycleStage.OfferReceived,          label: 'Offer',         color: '#fbbf24' },
  { key: ApplicationLifecycleStage.Rejected,               label: 'Rejected',      color: '#f87171' },
  { key: ApplicationLifecycleStage.ActionRequired,         label: 'Action Needed', color: '#f59e0b' },
  { key: ApplicationLifecycleStage.NeedsReview,            label: 'Needs Review',  color: '#94a3b8' },
  { key: ApplicationLifecycleStage.SubmissionUnknown,      label: 'Unconfirmed',   color: '#64748b' },
  { key: ApplicationLifecycleStage.Ineligible,             label: 'Ineligible',    color: '#475569' },
];

function StageDonut({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();
  const data = STAGE_CFG
    .map((s) => ({ ...s, value: entries.filter((e) => e.currentLifecycleStage === s.key).length }))
    .filter((d) => d.value > 0);
  const total = data.reduce((s, d) => s + d.value, 0);

  if (total === 0) return <Empty />;

  return (
    <div className="flex items-center gap-5">
      <div className="relative flex-shrink-0" style={{ width: 140, height: 140 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} cx="50%" cy="50%" innerRadius={42} outerRadius={65} dataKey="value" stroke="none" paddingAngle={2}>
              {data.map((entry, i) => <Cell key={i} fill={entry.color} />)}
            </Pie>
            <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} labelStyle={{ display: 'none' }}
              formatter={(v, name) => [v ?? 0, name ?? '']} />
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className={cn('text-2xl font-bold leading-none', tc.t1)}>{total}</span>
          <span className={cn('text-[9px] mt-0.5', tc.t5)}>total</span>
        </div>
      </div>
      <div className="flex flex-col gap-2.5 flex-1 min-w-0">
        {data.map((s) => (
          <div key={s.key} className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: s.color }} />
            <span className={cn('text-xs flex-1 truncate', tc.t3)}>{s.label}</span>
            <span className="text-sm font-bold tabular-nums" style={{ color: s.color }}>{s.value}</span>
            <span className={cn('text-[10px] tabular-nums w-8 text-right', tc.t5)}>{Math.round((s.value / total) * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 4. Pipeline funnel ────────────────────────────────────────────────────────

function PipelineFunnel({ entries, discoveredCount }: {
  entries: ApplicationTrackerEntry[]; discoveredCount: number;
}) {
  const tc = useTC();
  const applied      = entries.length;
  const submitted    = entries.filter((e) => e.currentLifecycleStage === ApplicationLifecycleStage.Submitted).length;
  const acknowledged = entries.filter((e) => e.currentLifecycleStage === ApplicationLifecycleStage.AcknowledgedByEmployer).length;
  const interview    = entries.filter((e) => e.currentLifecycleStage === ApplicationLifecycleStage.InterviewScheduled).length;
  const offer        = entries.filter((e) => e.currentLifecycleStage === ApplicationLifecycleStage.OfferReceived).length;

  const stages = [
    { label: 'Discovered', value: discoveredCount + applied, color: '#7c3aed' },
    { label: 'Applied',    value: applied,                   color: '#06b6d4' },
    { label: 'Submitted',  value: submitted,                 color: '#34d399' },
    ...(acknowledged > 0 ? [{ label: 'Acknowledged', value: acknowledged, color: '#818cf8' }] : []),
    ...(interview    > 0 ? [{ label: 'Interview',    value: interview,    color: '#f59e0b' }] : []),
    ...(offer        > 0 ? [{ label: 'Offer',        value: offer,        color: '#fbbf24' }] : []),
  ].filter((s) => s.value > 0);

  const max = Math.max(1, ...stages.map((s) => s.value));

  if (stages.length === 0) return <Empty />;

  return (
    <div className="flex flex-col gap-3">
      {stages.map(({ label, value, color }) => {
        const pct = stages[0].value > 0 ? Math.round((value / stages[0].value) * 100) : 0;
        return (
          <div key={label} className="flex items-center gap-3 min-w-0">
            <span className={cn('text-[10px] w-24 flex-shrink-0 text-right', tc.t4)}>{label}</span>
            <div className="flex-1 h-7 rounded-xl overflow-hidden relative"
              style={{ background: tc.d ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' }}>
              <div
                className="h-full rounded-xl transition-all duration-500"
                style={{
                  width: `${(value / max) * 100}%`,
                  background: `linear-gradient(90deg, ${color}bb, ${color})`,
                  boxShadow: `inset 0 1px 0 rgba(255,255,255,0.15)`,
                }}
              />
              <span className={cn('absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold tabular-nums', tc.t2)}>
                {value.toLocaleString()} <span className={cn('font-normal', tc.t5)}>({pct}%)</span>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── 5. Company stacked bar ────────────────────────────────────────────────────

function CompanyBarChart({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();
  const map = new Map<string, { submitted: number; acknowledged: number; interview: number; rejected: number }>();
  entries.forEach((e) => {
    if (!map.has(e.companyName)) map.set(e.companyName, { submitted: 0, acknowledged: 0, interview: 0, rejected: 0 });
    const c = map.get(e.companyName)!;
    if      (e.currentLifecycleStage === ApplicationLifecycleStage.Submitted)              c.submitted++;
    else if (e.currentLifecycleStage === ApplicationLifecycleStage.AcknowledgedByEmployer) c.acknowledged++;
    else if (e.currentLifecycleStage === ApplicationLifecycleStage.InterviewScheduled)     c.interview++;
    else if (e.currentLifecycleStage === ApplicationLifecycleStage.Rejected)               c.rejected++;
  });
  const data = Array.from(map.entries())
    .map(([name, v]) => ({ name: name.length > 11 ? name.slice(0, 11) + '…' : name, ...v }))
    .sort((a, b) => (b.submitted + b.acknowledged + b.interview + b.rejected) - (a.submitted + a.acknowledged + a.interview + a.rejected))
    .slice(0, 10);

  if (!data.length) return <Empty />;

  return (
    <div style={{ height: 220 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={tc.d ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'} vertical={false} />
          <XAxis dataKey="name" tick={{ fontSize: 9, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 9, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
          <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} />
          <Legend iconSize={8} wrapperStyle={{ fontSize: 10, color: tc.d ? '#64748b' : '#94a3b8' }} />
          <Bar dataKey="submitted"    name="Submitted"    stackId="a" fill="#34d399" radius={[0,0,0,0]} />
          <Bar dataKey="acknowledged" name="Acknowledged" stackId="a" fill="#818cf8" radius={[0,0,0,0]} />
          <Bar dataKey="interview"    name="Interview"    stackId="a" fill="#06b6d4" radius={[0,0,0,0]} />
          <Bar dataKey="rejected"     name="Rejected"     stackId="a" fill="#f87171" radius={[4,4,0,0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── 6. Day-of-week pattern ────────────────────────────────────────────────────

function DayOfWeekChart({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();
  const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const counts = [0, 0, 0, 0, 0, 0, 0];
  entries.forEach((e) => {
    const raw = e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc;
    if (!raw) return;
    const d = new Date(raw);
    counts[(d.getDay() + 6) % 7]++;
  });
  const data = DOW.map((day, i) => ({ day, apps: counts[i] }));

  if (!data.some((d) => d.apps > 0)) return <Empty />;

  return (
    <div style={{ height: 160 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={tc.d ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'} vertical={false} />
          <XAxis dataKey="day" tick={{ fontSize: 10, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 9, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
          <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} />
          <Bar dataKey="apps" name="Applications" fill="#6366f1" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── 7. Match score distribution ───────────────────────────────────────────────

function MatchScoreChart({ matches }: { matches: CompassMatch[] }) {
  const tc = useTC();
  const buckets = [
    { range: '<50',    min: 0,  max: 50,  count: 0 },
    { range: '50–59',  min: 50, max: 60,  count: 0 },
    { range: '60–69',  min: 60, max: 70,  count: 0 },
    { range: '70–79',  min: 70, max: 80,  count: 0 },
    { range: '80–89',  min: 80, max: 90,  count: 0 },
    { range: '90–100', min: 90, max: 101, count: 0 },
  ];
  matches.forEach((m) => {
    const b = buckets.find((b) => m.matchScore >= b.min && m.matchScore < b.max);
    if (b) b.count++;
  });
  const data = buckets.map(({ range, count }) => ({ range, count }));

  if (!data.some((d) => d.count > 0)) return <Empty label="No match data yet" />;

  return (
    <div style={{ height: 160 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={tc.d ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'} vertical={false} />
          <XAxis dataKey="range" tick={{ fontSize: 9, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 9, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
          <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} />
          <Bar dataKey="count" name="Jobs" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── 8. Radar — weekly application profile ────────────────────────────────────

function WeeklyRadar({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();
  const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const counts = [0, 0, 0, 0, 0, 0, 0];
  entries.forEach((e) => {
    const raw = e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc;
    if (!raw) return;
    counts[(new Date(raw).getDay() + 6) % 7]++;
  });
  const data = DOW.map((day, i) => ({ day, value: counts[i] }));
  if (!data.some((d) => d.value > 0)) return <Empty />;

  return (
    <div style={{ height: 200 }}>
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} margin={{ top: 10, right: 20, left: 20, bottom: 10 }}>
          <PolarGrid stroke={tc.d ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'} />
          <PolarAngleAxis dataKey="day" tick={{ fontSize: 10, fill: tc.d ? '#64748b' : '#94a3b8' }} />
          <Radar name="Apps" dataKey="value" stroke="#7c3aed" fill="#7c3aed" fillOpacity={tc.d ? 0.25 : 0.15} strokeWidth={1.5} />
          <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── 9. Activity heatmap (GitHub style, 16 weeks) ──────────────────────────────

function ActivityHeatmap({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();
  const isDark = tc.d;

  const dateMap = new Map<string, number>();
  entries.forEach((e) => {
    const raw = e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc;
    if (!raw) return;
    const ds = localDateKey(raw);
    dateMap.set(ds, (dateMap.get(ds) ?? 0) + 1);
  });

  const today = new Date();
  const dayIdx = (today.getDay() + 6) % 7;
  const start  = new Date(today);
  start.setDate(today.getDate() - dayIdx - 7 * 15);

  const WEEKS = 16, CELL = 13, GAP = 3;
  const cols: { date: string; count: number; label: string; isToday: boolean; monthLabel?: string }[][] = [];
  let prevMonth = -1;

  for (let w = 0; w < WEEKS; w++) {
    const col: typeof cols[0] = [];
    for (let d = 0; d < 7; d++) {
      const cell = new Date(start);
      cell.setDate(start.getDate() + w * 7 + d);
      if (cell > today) continue;
      const ds = localDateKey(cell);
      const m  = cell.getMonth();
      col.push({
        date: ds,
        count: dateMap.get(ds) ?? 0,
        label: cell.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        isToday: ds === localDateKey(today),
        monthLabel: d === 0 && m !== prevMonth ? cell.toLocaleDateString('en-US', { month: 'short' }) : undefined,
      });
      if (d === 0) prevMonth = m;
    }
    cols.push(col);
  }

  const heat = (n: number) => {
    if (n === 0) return isDark ? 'rgba(255,255,255,0.05)' : 'rgba(109,40,217,0.07)';
    if (n <= 2)  return isDark ? 'rgba(99,102,241,0.4)'  : '#c4b5fd';
    if (n <= 5)  return isDark ? 'rgba(139,92,246,0.7)'  : '#8b5cf6';
    return isDark ? '#a78bfa' : '#6d28d9';
  };

  const total = Array.from(dateMap.values()).reduce((s, v) => s + v, 0);

  return (
    <div>
      <div className="flex gap-4 mb-3">
        <span className={cn('text-sm font-bold tabular-nums', tc.t1)}>{total}</span>
        <span className={cn('text-xs pt-0.5', tc.t5)}>applications in the last 16 weeks</span>
        <div className="ml-auto flex items-center gap-1.5">
          <span className={cn('text-[9px]', tc.t5)}>Less</span>
          {[0, 1, 3, 6].map((n) => (
            <div key={n} style={{ width: 10, height: 10, borderRadius: 2, background: heat(n) }} />
          ))}
          <span className={cn('text-[9px]', tc.t5)}>More</span>
        </div>
      </div>

      <div style={{ paddingLeft: 32, overflowX: 'auto' }}>
        <div className="flex mb-1" style={{ gap: GAP }}>
          {cols.map((col, wi) => (
            <div key={wi} style={{ width: CELL, flexShrink: 0 }}
              className={cn('text-[9px] font-medium leading-none', tc.t5)}>
              {col[0]?.monthLabel ?? ''}
            </div>
          ))}
        </div>
        <div className="flex">
          <div className="flex flex-col mr-1.5 flex-shrink-0" style={{ gap: GAP, width: 24 }}>
            {['M', '', 'W', '', 'F', '', 'S'].map((l, i) => (
              <div key={i} style={{ height: CELL }}
                className={cn('text-[9px] leading-none flex items-center justify-end', tc.t5)}>{l}</div>
            ))}
          </div>
          <div className="flex" style={{ gap: GAP }}>
            {cols.map((col, wi) => (
              <div key={wi} className="flex flex-col" style={{ gap: GAP }}>
                {col.map((cell) => (
                  <div
                    key={cell.date}
                    title={`${cell.label}: ${cell.count} apps`}
                    style={{
                      width: CELL, height: CELL, borderRadius: 3, flexShrink: 0,
                      background: heat(cell.count),
                      outline: cell.isToday ? `2px solid ${isDark ? '#6366f1' : '#7c3aed'}` : undefined,
                      outlineOffset: 1,
                    }}
                    className="hover:scale-125 transition-transform cursor-default"
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── 10. Top companies pie ─────────────────────────────────────────────────────

const PIE_COLORS = ['#7c3aed','#06b6d4','#34d399','#f59e0b','#fb923c','#ec4899','#6366f1','#10b981'];

function CompanyPieChart({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();
  const map = new Map<string, number>();
  entries.forEach((e) => map.set(e.companyName, (map.get(e.companyName) ?? 0) + 1));
  const data = Array.from(map.entries())
    .sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([name, value]) => ({ name, value }));

  if (!data.length) return <Empty />;

  return (
    <div className="flex items-center gap-4">
      <div style={{ width: 160, height: 160, flexShrink: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} cx="50%" cy="50%" outerRadius={72} dataKey="value" stroke="none" paddingAngle={2}>
              {data.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
            </Pie>
            <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem}
              formatter={(v, name) => [v ?? 0, name ?? '']} labelStyle={{ display: 'none' }} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-col gap-1.5 flex-1 min-w-0">
        {data.map(({ name, value }, i) => (
          <div key={name} className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
            <span className={cn('text-[10px] flex-1 truncate', tc.t3)}>{name}</span>
            <span className={cn('text-[10px] font-bold tabular-nums', tc.t2)}>{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── 11. Hourly distribution ───────────────────────────────────────────────────

function HourlyChart({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();
  const counts = Array.from({ length: 24 }, () => 0);
  entries.forEach((e) => {
    const raw = e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc;
    if (!raw) return;
    counts[new Date(raw).getHours()]++;
  });

  const labels = ['12a','1a','2a','3a','4a','5a','6a','7a','8a','9a','10a','11a',
                   '12p','1p','2p','3p','4p','5p','6p','7p','8p','9p','10p','11p'];
  const data = counts.map((count, h) => ({ hour: labels[h], count }));

  if (!data.some((d) => d.count > 0)) return <Empty />;

  const peakHour = data.reduce((best, d) => d.count > best.count ? d : best, data[0]);

  return (
    <>
      <div style={{ height: 160 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={tc.d ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'} vertical={false} />
            <XAxis dataKey="hour" tick={{ fontSize: 8, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false}
              interval={2} />
            <YAxis tick={{ fontSize: 9, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
            <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} />
            <Bar dataKey="count" name="Applications" radius={[3, 3, 0, 0]}>
              {data.map((entry, i) => (
                <Cell key={i} fill={entry.hour === peakHour.hour
                  ? (tc.d ? '#7c3aed' : '#7c3aed')
                  : (tc.d ? 'rgba(99,102,241,0.4)' : 'rgba(124,58,237,0.25)')} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className={cn('text-[10px] mt-1', tc.t5)}>
        Peak: <span className={cn('font-semibold', tc.t2)}>{peakHour.hour}</span> · {peakHour.count} applications
      </p>
    </>
  );
}

// ── 12. Top job titles (horizontal bar) ──────────────────────────────────────

function TopTitlesChart({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();
  const map = new Map<string, number>();
  entries.forEach((e) => {
    const title = e.jobTitle.replace(/\s*(I+|IV|V|Senior|Jr\.?|Junior|Sr\.?)\s*/gi, ' ').trim();
    map.set(title, (map.get(title) ?? 0) + 1);
  });
  const data = Array.from(map.entries())
    .sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([title, count]) => ({
      title: title.length > 28 ? title.slice(0, 28) + '…' : title,
      count,
    }));

  if (!data.length) return <Empty />;

  return (
    <div style={{ height: 220 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 40, left: 4, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={tc.d ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'} horizontal={false} />
          <XAxis type="number" tick={{ fontSize: 9, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
          <YAxis type="category" dataKey="title" tick={{ fontSize: 9, fill: tc.d ? '#94a3b8' : '#475569' }} axisLine={false} tickLine={false} width={120} />
          <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} />
          <Bar dataKey="count" name="Applied" fill="#06b6d4" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── 13. This week vs last week ────────────────────────────────────────────────

function WeekComparisonChart({ entries }: { entries: ApplicationTrackerEntry[] }) {
  const tc = useTC();
  const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const now = new Date();
  const todayDow = (now.getDay() + 6) % 7; // 0=Mon

  // Start of this week (Monday)
  const thisWeekStart = new Date(now);
  thisWeekStart.setDate(now.getDate() - todayDow);
  thisWeekStart.setHours(0, 0, 0, 0);

  const lastWeekStart = new Date(thisWeekStart);
  lastWeekStart.setDate(thisWeekStart.getDate() - 7);
  const lastWeekEnd = new Date(thisWeekStart);

  const thisWeek = Array.from({ length: 7 }, () => 0);
  const lastWeek = Array.from({ length: 7 }, () => 0);

  entries.forEach((e) => {
    const raw = e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc;
    if (!raw) return;
    const d = new Date(raw);
    if (d >= thisWeekStart && d <= now) {
      thisWeek[(d.getDay() + 6) % 7]++;
    } else if (d >= lastWeekStart && d < lastWeekEnd) {
      lastWeek[(d.getDay() + 6) % 7]++;
    }
  });

  const data = DOW.map((day, i) => ({ day, thisWeek: thisWeek[i], lastWeek: lastWeek[i] }));
  const thisTotal = thisWeek.reduce((s, v) => s + v, 0);
  const lastTotal = lastWeek.reduce((s, v) => s + v, 0);

  if (!data.some((d) => d.thisWeek > 0 || d.lastWeek > 0)) return <Empty />;

  const delta = thisTotal - lastTotal;

  return (
    <>
      <div className="flex items-baseline gap-3 mb-1">
        <span className={cn('text-xs font-semibold', tc.t2)}>
          This week: <span className={tc.purple}>{thisTotal}</span>
        </span>
        <span className={cn('text-xs', tc.t4)}>vs last week: {lastTotal}</span>
        {delta !== 0 && (
          <span className={cn('text-xs font-semibold ml-auto',
            delta > 0 ? (tc.d ? 'text-emerald-400' : 'text-emerald-600') : (tc.d ? 'text-red-400' : 'text-red-500'))}>
            {delta > 0 ? '+' : ''}{delta}
          </span>
        )}
      </div>
      <div style={{ height: 160 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }} barCategoryGap="25%">
            <CartesianGrid strokeDasharray="3 3" stroke={tc.d ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'} vertical={false} />
            <XAxis dataKey="day" tick={{ fontSize: 10, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fontSize: 9, fill: tc.d ? '#475569' : '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
            <RechartsTooltip contentStyle={tc.tooltipStyle} itemStyle={tc.tooltipItem} />
            <Legend iconSize={8} wrapperStyle={{ fontSize: 10, color: tc.d ? '#64748b' : '#94a3b8' }} />
            <Bar dataKey="lastWeek" name="Last week" fill={tc.d ? 'rgba(99,102,241,0.3)' : 'rgba(124,58,237,0.2)'} radius={[3,3,0,0]} />
            <Bar dataKey="thisWeek" name="This week" fill={tc.d ? '#6366f1' : '#7c3aed'} radius={[3,3,0,0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

// ── Analytics page ────────────────────────────────────────────────────────────

export function Analytics() {
  const tc = useTC();
  const { data: profiles, isLoading: profilesLoading } = useProfiles();
  const profileId = profiles?.[0]?.candidateProfileId ?? '';
  const { data: rawEntries = [], isLoading: entriesLoading } = useLedgerEntries(profileId || undefined);
  const { data: matchesResult } = useMatches(profileId);
  const [originFilter, setOriginFilter] = useState<'all' | 'AUTOPILOT' | 'MANUAL'>('all');
  const [scopeFilter, setScopeFilter] = useState<'all_attempts' | 'confirmed'>('all_attempts');

  const confirmedEntries = rawEntries.filter((e) => !HIDDEN_STAGES.has(e.currentLifecycleStage));
  const scopedEntries = scopeFilter === 'all_attempts' ? rawEntries : confirmedEntries;
  const manualTotal = scopedEntries.filter((e) => e.applicationOrigin === 'MANUAL').length;
  const autoTotal = scopedEntries.length - manualTotal;
  const entries =
    originFilter === 'all'
      ? scopedEntries
      : originFilter === 'MANUAL'
        ? scopedEntries.filter((e) => e.applicationOrigin === 'MANUAL')
        : scopedEntries.filter((e) => e.applicationOrigin !== 'MANUAL');

  const isLoading = profilesLoading || entriesLoading;
  const matches   = matchesResult?.matches ?? [];

  const totalSentCount    = entries.filter((e) => CONFIRMED_SENT_STAGES.has(e.currentLifecycleStage)).length;
  const acknowledgedCount = entries.filter((e) => e.currentLifecycleStage === ApplicationLifecycleStage.AcknowledgedByEmployer).length;
  const interviewCount    = entries.filter((e) => e.currentLifecycleStage === ApplicationLifecycleStage.InterviewScheduled).length;
  const offerCount        = entries.filter((e) => e.currentLifecycleStage === ApplicationLifecycleStage.OfferReceived).length;
  const rejectedCount     = entries.filter((e) => e.currentLifecycleStage === ApplicationLifecycleStage.Rejected).length;
  const discoveredCount   = matches.length;

  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  weekStart.setHours(0, 0, 0, 0);
  const thisWeekCount = entries.filter((e) => {
    const raw = e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc;
    return raw && new Date(raw) >= weekStart;
  }).length;

  const manualPct = scopedEntries.length > 0 ? Math.round((manualTotal / scopedEntries.length) * 100) : 0;
  const autoPct = scopedEntries.length > 0 ? 100 - manualPct : 0;

  return (
    <div className="lg:ml-60 p-4 sm:p-6 xl:p-8">
      <TopBar
        title="Analytics"
        subtitle="All-time application totals first, followed by monthly, weekly, and daily breakdowns"
      />

      {isLoading ? <LoadingSpinner /> : (
        <div className="flex flex-col gap-4">

          {/* ── Scope + Effort Split + Origin Filter Bar ── */}
          <div className={cn('p-4 rounded-2xl flex flex-col xl:flex-row xl:items-center gap-4', tc.card)}>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                <span className={cn('text-[11px] font-bold uppercase tracking-wider', tc.t4)}>
                  {scopeFilter === 'all_attempts'
                    ? `All-Time Ledger · ${scopedEntries.length.toLocaleString()} Total Attempts`
                    : `Confirmed & Active · ${scopedEntries.length.toLocaleString()} Tracked (${rawEntries.length.toLocaleString()} total in ledger)`}
                </span>
                <div className="flex items-center gap-4 text-xs">
                  <span className={cn('flex items-center gap-1.5 font-semibold', tc.purple)}>
                    <Bot size={12} /> Autopilot: <span className="font-mono-num">{autoTotal.toLocaleString()}</span> ({autoPct}%)
                  </span>
                  <span className={cn('flex items-center gap-1.5 font-semibold', tc.sky)}>
                    <Hand size={12} /> Manual: <span className="font-mono-num">{manualTotal.toLocaleString()}</span> ({manualPct}%)
                  </span>
                </div>
              </div>
              <div className={cn('h-2.5 rounded-full overflow-hidden flex', tc.d ? 'bg-white/[0.06]' : 'bg-slate-100')}>
                {autoTotal > 0 && (
                  <div
                    className="h-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500"
                    style={{ width: `${autoPct}%` }}
                  />
                )}
                {manualTotal > 0 && (
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-500"
                    style={{ width: `${manualPct}%` }}
                  />
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Scope toggle: Entire Ledger (default, matches Dashboard Momentum) vs Confirmed Only */}
              <div className={cn('inline-flex p-0.5 flex-shrink-0', tc.tabBar)}>
                {([
                  ['all_attempts', `All Applied (${rawEntries.length.toLocaleString()})`],
                  ['confirmed', `Confirmed (${confirmedEntries.length})`],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    onClick={() => setScopeFilter(val)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer',
                      scopeFilter === val ? tc.tabActive : tc.tabInactive,
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Origin toggle */}
              <div className={cn('inline-flex p-0.5 flex-shrink-0', tc.tabBar)}>
                {([
                  ['all', 'All Effort'],
                  ['AUTOPILOT', 'Autopilot'],
                  ['MANUAL', 'Manual'],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    onClick={() => setOriginFilter(val)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer',
                      originFilter === val ? tc.tabActive : tc.tabInactive,
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* ── Stat row ── */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <StatCard label="Total Applied" value={entries.length.toLocaleString()} sub={`${totalSentCount} confirmed sent`}
              cardCls={tc.statMint}   valueCls={tc.mint}   iconCls={tc.iconMint}   icon={CheckCircle2} />
            <StatCard label="Acknowledged" value={acknowledgedCount} sub="employer replied"
              cardCls={tc.statPurple} valueCls={tc.purple} iconCls={tc.iconPurple} icon={MailCheck}    />
            <StatCard label="Interviews"   value={interviewCount}    sub="scheduled"
              cardCls={tc.statSky}    valueCls={tc.sky}    iconCls={tc.iconSky}    icon={CalendarDays} />
            <StatCard label="Offers"       value={offerCount}        sub="received"
              cardCls={tc.statAmber}  valueCls={tc.amber}  iconCls={tc.iconAmber}  icon={Award}        />
            <StatCard label="Rejected"     value={rejectedCount}     sub="closed"
              cardCls={tc.d ? 'rounded-2xl border border-red-500/20 bg-red-500/[0.07]' : 'bg-white rounded-2xl border border-red-200 shadow-sm'}
              valueCls={tc.d ? 'text-red-400' : 'text-red-600'}
              iconCls={tc.d ? 'bg-red-500/10' : 'bg-red-100'}
              icon={XCircle} />
            <StatCard label="This Week"    value={thisWeekCount}     sub={`${entries.length.toLocaleString()} in current view`}
              cardCls={tc.d ? 'rounded-2xl border border-indigo-500/20 bg-indigo-500/[0.07]' : 'bg-white rounded-2xl border border-indigo-200 shadow-sm'}
              valueCls={tc.d ? 'text-indigo-400' : 'text-indigo-600'}
              iconCls={tc.d ? 'bg-indigo-500/10' : 'bg-indigo-100'}
              icon={Clock3} />
          </div>

          {/* ── Row 1 (FIRST): Full-Width All-Time Cumulative Total ── */}
          <ChartCard
            title="All-Time Total Applications (Up Until Now)"
            sub={`Complete running total from day 1 through today — ${entries.length.toLocaleString()} applications in view`}
          >
            <CumulativeLineChart entries={entries} />
          </ChartCard>

          {/* ── Row 2: Monthly & Weekly Views ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ChartCard title="Monthly Applications" sub="All-time breakdown grouped by calendar month">
              <MonthlyBarChart entries={entries} />
            </ChartCard>
            <ChartCard title="Weekly Applications" sub="All-time breakdown grouped by week (Mon–Sun)">
              <WeeklyBarChart entries={entries} />
            </ChartCard>
          </div>

          {/* ── Row 3: Daily Applications (60d) + Week Over Week ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ChartCard title="Daily Applications" sub="Last 60 days — dashed line = average">
              <DailyAreaChart entries={entries} />
            </ChartCard>
            <ChartCard title="Week Over Week" sub="This week vs last week by day">
              <WeekComparisonChart entries={entries} />
            </ChartCard>
          </div>

          {/* ── Row 4: Time of Day + Stage Donut ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ChartCard title="Time of Day" sub="When you apply most — peak hour highlighted">
              <HourlyChart entries={entries} />
            </ChartCard>
            <ChartCard title="Stage Breakdown" sub="Current distribution across all entries in view">
              <StageDonut entries={entries} />
            </ChartCard>
          </div>

          {/* ── Row 5: Pipeline Funnel ── */}
          <ChartCard title="Application Pipeline" sub="Conversion rate through each stage">
            <PipelineFunnel entries={entries} discoveredCount={discoveredCount} />
          </ChartCard>

          {/* ── Row 5: Full-width heatmap ── */}
          <ChartCard title="Activity Heatmap" sub="16-week contribution calendar">
            <ActivityHeatmap entries={entries} />
          </ChartCard>

          {/* ── Row 6: Company stacked bar + Company pie ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ChartCard title="Applications by Company" sub="Stacked by outcome — top 10">
              <CompanyBarChart entries={entries} />
            </ChartCard>
            <ChartCard title="Company Distribution" sub="Top 8 companies by volume">
              <CompanyPieChart entries={entries} />
            </ChartCard>
          </div>

          {/* ── Row 7: Top job titles + Day of week ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ChartCard title="Top Job Titles" sub="Most common roles you apply to">
              <TopTitlesChart entries={entries} />
            </ChartCard>
            <ChartCard title="Day of Week Pattern" sub="Which days you apply most">
              <DayOfWeekChart entries={entries} />
            </ChartCard>
          </div>

          {/* ── Row 8: Weekly radar + Match score distribution ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ChartCard title="Weekly Activity Radar" sub="Application volume by weekday">
              <WeeklyRadar entries={entries} />
            </ChartCard>
            <ChartCard title="Match Score Distribution" sub="Histogram of job match scores">
              <MatchScoreChart matches={matches} />
            </ChartCard>
          </div>

        </div>
      )}
    </div>
  );
}
