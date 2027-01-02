import { createContext, useContext, useEffect, useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import {
  BarChart2,
  BookOpen,
  Bot,
  Briefcase,
  ChevronRight,
  FileText,
  LayoutDashboard,
  Library,
  Mail,
  Menu,
  Moon,
  Sun,
  User,
  X,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useTheme } from '../../lib/theme';
import { checkLocalRunner, getLocalRunnerStatus, subscribeLocalRunner, type LocalRunnerState } from '../../api/client';
import {
  useAutopilotStatus,
  useLedgerEntries,
  useProfiles,
  useVigilQueue,
} from '../../api/hooks';
import { ApplicationLifecycleStage, AutopilotState, VigilQueueItemStatus } from '../../types';

// ── Sidebar Context ───────────────────────────────────────────────────────────

const SidebarCtx = createContext({ open: false, toggle: () => {} });
export const useSidebar = () => useContext(SidebarCtx);

export function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <SidebarCtx.Provider value={{ open, toggle: () => setOpen((o) => !o) }}>
      {children}
    </SidebarCtx.Provider>
  );
}

// ── Profile Drawer Context ────────────────────────────────────────────────────

const ProfileDrawerCtx = createContext({ open: false, toggle: () => {} });
export const useProfileDrawer = () => useContext(ProfileDrawerCtx);

export function ProfileDrawerProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <ProfileDrawerCtx.Provider value={{ open, toggle: () => setOpen((o) => !o) }}>
      {children}
    </ProfileDrawerCtx.Provider>
  );
}

// ── Nav definition ────────────────────────────────────────────────────────────

const navGroups = [
  {
    label: 'Workspace',
    items: [
      { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
      { to: '/jobs', icon: Briefcase, label: 'Jobs' },
      { to: '/applications', icon: FileText, label: 'Applications' },
    ],
  },
  {
    label: 'Automation',
    items: [
      { to: '/autopilot', icon: Bot, label: 'Autopilot' },
      { to: '/outreach', icon: Mail, label: 'Outreach' },
      { to: '/recall', icon: Library, label: 'Answer Vault' },
    ],
  },
  {
    label: 'Insights',
    items: [
      { to: '/analytics', icon: BarChart2, label: 'Analytics' },
      { to: '/profile', icon: User, label: 'Profile' },
      { to: '/about', icon: BookOpen, label: 'About' },
    ],
  },
];

// ── Sidebar ───────────────────────────────────────────────────────────────────

export function Sidebar() {
  const { data: profiles } = useProfiles();
  const profileId = profiles?.[0]?.candidateProfileId ?? '';
  const { data: entries = [] } = useLedgerEntries(profileId || undefined);
  const { data: autopilot } = useAutopilotStatus();
  const { data: queue = [] } = useVigilQueue();
  const { open, toggle } = useSidebar();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [runnerState, setRunnerState] = useState<LocalRunnerState>(() => getLocalRunnerStatus());
  useEffect(() => subscribeLocalRunner(setRunnerState), []);

  const interviewCount = entries.filter(
    (e) => e.currentLifecycleStage === ApplicationLifecycleStage.InterviewScheduled,
  ).length;
  const queuedCount = queue.filter(
    (q) => q.status === VigilQueueItemStatus.Pending || q.status === VigilQueueItemStatus.Applying,
  ).length;
  const isRunning = autopilot?.state === AutopilotState.Running;
  const isPaused = autopilot?.state === AutopilotState.Paused;

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-30 lg:hidden"
          onClick={toggle}
        />
      )}

      <aside
        className={cn(
          'fixed left-0 top-0 h-full w-60 flex flex-col z-40 p-3',
          'transition-all duration-300 ease-in-out',
          open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
      >
        <div
          className={cn(
            'flex flex-col h-full w-full overflow-hidden relative',
            isDark ? 'clay-panel-dark' : 'clay-panel',
          )}
        >
        {/* Mobile close */}
        <button
          onClick={toggle}
          className={cn(
            'absolute right-3 top-4 lg:hidden p-1.5 rounded-xl transition-colors cursor-pointer z-10',
            isDark
              ? 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100',
          )}
          aria-label="Close menu"
        >
          <X size={16} />
        </button>

        {/* Brand */}
        <div className={cn('px-4 py-4', isDark ? 'border-b border-white/[0.06]' : 'border-b border-teal-100/80')}>
          <Link to="/" className="flex items-center gap-3 group">
            <div
              className={cn(
                'w-11 h-11 rounded-[16px] flex items-center justify-center flex-shrink-0 overflow-hidden transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3',
                isDark
                  ? 'bg-white/95 shadow-[0_8px_18px_rgba(20,184,166,0.3)] border border-white/20'
                  : 'bg-white shadow-[0_8px_18px_rgba(15,118,110,0.18),inset_0_2px_0_rgba(255,255,255,1)] border border-white',
              )}
            >
              <img
                src="/clay/rocket.png"
                alt="Lunova"
                className="w-9 h-9 object-contain"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className={cn('text-[16px] font-extrabold font-display tracking-tight', isDark ? 'text-white' : 'text-slate-900')}>
                  Lunova
                </span>
                <span
                  className={cn(
                    'text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full',
                    isDark ? 'bg-teal-500/20 text-teal-300' : 'bg-teal-100 text-teal-800',
                  )}
                >
                  Jade
                </span>
              </div>
              <p className={cn('text-[10px] leading-tight mt-0.5', isDark ? 'text-slate-400' : 'text-slate-500')}>
                Autonomous Job Pilot
              </p>
            </div>
          </Link>
        </div>

        {/* Navigation groups */}
        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto">
          {navGroups.map((group) => (
            <div key={group.label}>
              <p
                className={cn(
                  'px-3 mb-1.5 text-[10px] font-bold uppercase tracking-widest',
                  isDark ? 'text-slate-500' : 'text-slate-400',
                )}
              >
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map(({ to, icon: Icon, label }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    onClick={() => { if (open) toggle(); }}
                    className={({ isActive: active }) =>
                      cn(
                        'flex items-center gap-2.5 px-3 py-2.5 rounded-[14px] text-[13px] font-semibold transition-all group',
                        active
                          ? 'clay-btn-primary text-white'
                          : isDark
                            ? 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.05] border border-transparent'
                            : 'text-slate-600 hover:text-indigo-700 hover:bg-indigo-50/70 border border-transparent',
                      )
                    }
                  >
                    {({ isActive: active }) => (
                      <>
                        <Icon
                          size={15}
                          className={cn(
                            'flex-shrink-0 transition-colors',
                            active
                              ? 'text-white'
                              : isDark
                                ? 'text-slate-500 group-hover:text-slate-200'
                                : 'text-slate-400 group-hover:text-indigo-600',
                          )}
                        />
                        <span className="flex-1 truncate">{label}</span>

                        {label === 'Applications' && interviewCount > 0 && (
                          <span
                            className={cn(
                              'text-[10px] font-bold font-mono-num px-1.5 py-0.5 rounded-full leading-none',
                              isDark ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-400/30' : 'bg-indigo-100 text-indigo-700',
                            )}
                          >
                            {interviewCount}
                          </span>
                        )}

                        {label === 'Autopilot' && (
                          isRunning ? (
                            <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
                              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                            </span>
                          ) : queuedCount > 0 ? (
                            <span
                              className={cn(
                                'text-[10px] font-bold font-mono-num px-1.5 py-0.5 rounded-full leading-none',
                                isDark ? 'bg-indigo-500/20 text-indigo-300' : 'bg-indigo-100 text-indigo-700',
                              )}
                            >
                              {queuedCount}
                            </span>
                          ) : null
                        )}

                        {active && <ChevronRight size={12} className={isDark ? 'text-indigo-400/70' : 'text-indigo-400'} />}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Live Engine Status Footer */}
        <div className={cn('p-3', isDark ? 'border-t border-white/[0.06]' : 'border-t border-slate-100')}>
          <Link
            to="/autopilot"
            onClick={() => { if (open) toggle(); }}
            className={cn(
              'flex items-center gap-2.5 p-2.5 rounded-xl border transition-all',
              isRunning
                ? isDark
                  ? 'bg-emerald-500/10 border-emerald-500/25 hover:bg-emerald-500/15'
                  : 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100/70'
                : isPaused
                  ? isDark
                    ? 'bg-amber-500/10 border-amber-500/25 hover:bg-amber-500/15'
                    : 'bg-amber-50 border-amber-200 hover:bg-amber-100/70'
                  : isDark
                    ? 'bg-white/[0.03] border-white/[0.07] hover:bg-white/[0.06]'
                    : 'bg-slate-50 border-slate-200/80 hover:bg-slate-100/70',
            )}
          >
            <span
              className={cn(
                'w-2.5 h-2.5 rounded-full flex-shrink-0',
                isRunning
                  ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                  : isPaused
                    ? 'bg-amber-400'
                    : isDark ? 'bg-slate-600' : 'bg-slate-300',
              )}
            />
            <div className="flex-1 min-w-0">
              <p className={cn('text-xs font-semibold leading-tight', isDark ? 'text-slate-200' : 'text-slate-700')}>
                {isRunning ? 'Autopilot Running' : isPaused ? 'Autopilot Paused' : 'Autopilot Ready'}
              </p>
              <p className={cn('text-[10px] mt-0.5 truncate', isDark ? 'text-slate-400' : 'text-slate-500')}>
                {isRunning
                  ? `${autopilot?.successCount ?? 0} applied · ${queuedCount} left`
                  : queuedCount > 0
                    ? `${queuedCount} job${queuedCount === 1 ? '' : 's'} queued`
                    : 'Click to configure'}
              </p>
            </div>
            <ChevronRight size={13} className={isDark ? 'text-slate-500' : 'text-slate-400'} />
          </Link>
          {runnerState !== 'local-dev' && (
            <button
              type="button"
              onClick={() => { void checkLocalRunner(); }}
              title={
                runnerState === 'connected'
                  ? 'Connected to your local PC runner at http://127.0.0.1:3847'
                  : 'Read-only cloud preview. Start your local PC runner on port 3847 and click to reconnect.'
              }
              className={cn(
                'mt-2 w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[10px] font-medium border transition-colors cursor-pointer',
                runnerState === 'connected'
                  ? isDark
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : isDark
                    ? 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-slate-200'
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-700',
              )}
            >
              <span
                className={cn(
                  'w-1.5 h-1.5 rounded-full flex-shrink-0',
                  runnerState === 'connected' ? 'bg-emerald-400' : isDark ? 'bg-slate-500' : 'bg-slate-400',
                )}
              />
              <span className="truncate">
                {runnerState === 'connected' ? 'Local PC Runner · Connected' : 'Cloud Preview · Read-Only'}
              </span>
            </button>
          )}
        </div>
        </div>
      </aside>
    </>
  );
}

// ── TopBar ────────────────────────────────────────────────────────────────────

export function TopBar({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  const { toggle } = useSidebar();
  const { toggle: openProfile } = useProfileDrawer();
  const { theme, toggleTheme } = useTheme();
  const { data: profiles } = useProfiles();
  const profile = profiles?.[0];
  const initials = profile
    ? `${profile.firstName[0]}${profile.lastName[0]}`.toUpperCase()
    : null;

  const isDark = theme === 'dark';

  return (
    <div className="flex items-center gap-3 mb-6">
      <button
        onClick={toggle}
        className={cn(
          'lg:hidden p-2 -ml-1 rounded-xl transition-colors cursor-pointer flex-shrink-0',
          isDark
            ? 'text-slate-400 hover:text-slate-100 hover:bg-white/5'
            : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100',
        )}
        aria-label="Open menu"
      >
        <Menu size={18} />
      </button>
      <div className="flex-1 min-w-0">
        <h1 className={cn('text-xl sm:text-2xl font-bold font-display truncate', isDark ? 'text-white' : 'text-slate-900')}>
          {title}
        </h1>
        {subtitle && (
          <p className={cn('text-xs sm:text-sm mt-0.5 truncate', isDark ? 'text-slate-400' : 'text-slate-500')}>
            {subtitle}
          </p>
        )}
      </div>

      {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}

      <button
        onClick={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          toggleTheme(r.left + r.width / 2, r.top + r.height / 2);
        }}
        className={cn(
          'w-10 h-10 rounded-[14px] flex items-center justify-center transition-all cursor-pointer flex-shrink-0',
          isDark ? 'clay-btn-dark text-amber-300' : 'clay-btn-light text-indigo-600',
        )}
        aria-label="Toggle theme"
        title={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
      >
        {isDark ? <Sun size={16} /> : <Moon size={16} />}
      </button>

      <button
        onClick={openProfile}
        className={cn(
          'w-10 h-10 rounded-[14px] flex items-center justify-center transition-all cursor-pointer flex-shrink-0',
          'clay-btn-primary',
        )}
        aria-label="Open profile drawer"
        title="Candidate Profile"
      >
        {initials ? (
          <span className="text-xs font-bold text-white">{initials}</span>
        ) : (
          <User size={15} className="text-white/90" />
        )}
      </button>
    </div>
  );
}

// ── PageShell ─────────────────────────────────────────────────────────────────

export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="lg:ml-60 min-h-screen p-4 sm:p-6 xl:p-8">
      {children}
    </div>
  );
}

// ── Shared UI helpers ─────────────────────────────────────────────────────────

export function EmptyState({ icon: Icon, title, body }: { icon: React.ElementType; title: string; body: string }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div
        className={cn(
          'w-16 h-16 rounded-2xl flex items-center justify-center mb-4',
          isDark ? 'surface-dark' : 'surface-light',
        )}
      >
        <Icon size={26} className={isDark ? 'text-indigo-400/70' : 'text-indigo-500/70'} />
      </div>
      <h3 className={cn('text-base font-semibold mb-1', isDark ? 'text-slate-200' : 'text-slate-800')}>{title}</h3>
      <p className={cn('text-sm max-w-xs', isDark ? 'text-slate-400' : 'text-slate-500')}>{body}</p>
    </div>
  );
}

export function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-20">
      <div className="w-8 h-8 rounded-full border-2 border-indigo-500/25 border-t-indigo-500 animate-spin" />
    </div>
  );
}

export function BookOpen2(props: React.ComponentProps<typeof BookOpen>) {
  return <BookOpen {...props} />;
}
