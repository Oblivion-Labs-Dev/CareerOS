import { useMemo, useState } from 'react';
import {
  Bot,
  Compass,
  Cpu,
  Database,
  FileText,
  Filter,
  GitBranch,
  Globe,
  Layers,
  MailCheck,
  Plug,
  Radar,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { TopBar } from '../components/layout/Sidebar';
import {
  useAutopilotStatus,
  useBoards,
  useLedgerEntries,
  useMatches,
  useProfiles,
} from '../api/hooks';
import { useTheme } from '../lib/theme';
import { cn } from '../lib/utils';

type ConnectorCategory = 'Direct ATS API' | 'Enterprise Cloud' | 'Curated Direct Feed';

interface ConnectorMeta {
  key: string;
  name: string;
  category: ConnectorCategory;
  description: string;
  examples: string;
  featured?: boolean;
}

const CONNECTORS: ConnectorMeta[] = [
  {
    key: 'GREENHOUSE',
    name: 'Greenhouse',
    category: 'Direct ATS API',
    description: 'Public boards JSON API with full descriptions & direct forms.',
    examples: 'Stripe, Coinbase, Anthropic, Airbnb, Databricks, Figma, Brex, Datadog',
    featured: true,
  },
  {
    key: 'ASHBY',
    name: 'Ashby',
    category: 'Direct ATS API',
    description: 'Modern startup ATS API powering high-growth AI & SaaS companies.',
    examples: 'OpenAI, Perplexity, Linear, Notion, Ramp, Scale AI, Harvey, ElevenLabs',
    featured: true,
  },
  {
    key: 'EIGHTFOLD',
    name: 'Eightfold AI',
    category: 'Enterprise Cloud',
    description: 'PCSX enterprise recruiting API for Fortune 500 tech & semiconductor orgs.',
    examples: 'NVIDIA, Qualcomm, Micron, PayPal, Morgan Stanley, Applied Materials, Lam Research, Starbucks, Dexcom',
    featured: true,
  },
  {
    key: 'LEVER',
    name: 'Lever',
    category: 'Direct ATS API',
    description: 'Public postings API with structured location, team, and direct apply URLs.',
    examples: 'Netflix, Palantir, Zoox, Plaid, Ro, Eventbrite',
  },
  {
    key: 'ORACLE_HCM',
    name: 'Oracle Cloud HCM',
    category: 'Enterprise Cloud',
    description: 'Oracle Recruiting Cloud REST API for Fortune 500 & global banking tech.',
    examples: 'Oracle, JPMorgan Chase, Goldman Sachs, BNY Mellon',
    featured: true,
  },
  {
    key: 'WORKDAY',
    name: 'Workday',
    category: 'Enterprise Cloud',
    description: 'Workday CXS JSON endpoint powering enterprise career portals.',
    examples: 'Salesforce, Adobe, Intel, Cisco, Capital One, CrowdStrike, Mastercard, Fidelity, Bank of America',
    featured: true,
  },
  {
    key: 'SMARTRECRUITERS',
    name: 'SmartRecruiters',
    category: 'Direct ATS API',
    description: 'Public postings API across global tech, fintech, and enterprise teams.',
    examples: 'Visa, Bosch, ServiceNow ecosystem, 220+ boards',
  },
  {
    key: 'JAZZHR',
    name: 'JazzHR',
    category: 'Direct ATS API',
    description: 'Direct employer ATS feeds for SMB & growth-stage software teams.',
    examples: '190+ US engineering employers',
  },
  {
    key: 'RIPPLING',
    name: 'Rippling ATS',
    category: 'Direct ATS API',
    description: 'Public Rippling careers board API used by venture-backed startups.',
    examples: '155+ US tech & SaaS startups',
  },
  {
    key: 'WORKABLE',
    name: 'Workable',
    category: 'Direct ATS API',
    description: 'Public widget API with structured titles, locations, and direct forms.',
    examples: '145+ software & AI startups',
  },
  {
    key: 'BAMBOOHR',
    name: 'BambooHR',
    category: 'Direct ATS API',
    description: 'Direct company career board JSON feeds for mid-size US tech employers.',
    examples: '115+ US companies',
  },
  {
    key: 'JOBVITE',
    name: 'Jobvite',
    category: 'Direct ATS API',
    description: 'Direct enterprise ATS XML/JSON feeds for established software companies.',
    examples: '50+ enterprise tech boards',
  },
  {
    key: 'SIMPLIFY_JOBS',
    name: 'SimplifyJobs / SpeedyApply / Jobright',
    category: 'Curated Direct Feed',
    description: 'GitHub-curated New Grad & SWE direct-ATS lists linking straight to company portals.',
    examples: 'SimplifyJobs New Grad, SpeedyApply SWE/AI, Jobright SWE/AI',
  },
  {
    key: 'PINPOINT',
    name: 'Pinpoint',
    category: 'Direct ATS API',
    description: 'Public JSON job board feeds for modern product engineering teams.',
    examples: '16+ tech boards',
  },
  {
    key: 'RECRUITEE',
    name: 'Recruitee',
    category: 'Direct ATS API',
    description: 'Public offers API for product & SaaS engineering orgs.',
    examples: '8+ SaaS boards',
  },
  {
    key: 'BREEZY',
    name: 'Breezy HR',
    category: 'Direct ATS API',
    description: 'Public JSON positions feed for agile startups.',
    examples: '8+ startup boards',
  },
  {
    key: 'ICIMS',
    name: 'iCIMS',
    category: 'Enterprise Cloud',
    description: 'Enterprise recruiting portal connector for large US corporations.',
    examples: '4+ enterprise portals',
  },
  {
    key: 'GEM',
    name: 'Gem',
    category: 'Direct ATS API',
    description: 'Gem public job board API for modern recruiting teams.',
    examples: 'Direct Gem-hosted career pages',
  },
  {
    key: 'TEAMTAILOR',
    name: 'Teamtailor',
    category: 'Direct ATS API',
    description: 'Public Teamtailor careers API for international & US tech teams.',
    examples: 'Direct Teamtailor career sites',
  },
  {
    key: 'PERSONIO',
    name: 'Personio',
    category: 'Direct ATS API',
    description: 'Public XML job feed for tech & product organizations.',
    examples: 'Direct Personio career sites',
  },
  {
    key: 'INDEED',
    name: 'Indeed Direct Feed',
    category: 'Curated Direct Feed',
    description: 'Filtered feed retaining only direct employer ATS URLs (aggregators dropped by Compass).',
    examples: 'Direct-apply listings only',
  },
];

export function About() {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [catFilter, setCatFilter] = useState<'ALL' | ConnectorCategory>('ALL');

  const { data: boards = [] } = useBoards();
  const { data: profiles = [] } = useProfiles();
  const primaryProfileId = profiles[0]?.candidateProfileId ?? '';
  const { data: matchesResult } = useMatches(primaryProfileId);
  const { data: entries = [] } = useLedgerEntries(primaryProfileId || undefined);
  const { data: autopilot } = useAutopilotStatus();

  const boardCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of boards) {
      map.set(b.sourceSystem, (map.get(b.sourceSystem) ?? 0) + 1);
    }
    return map;
  }, [boards]);

  const filteredConnectors = useMemo(() => {
    const list =
      catFilter === 'ALL' ? CONNECTORS : CONNECTORS.filter((c) => c.category === catFilter);
    return [...list].sort((a, b) => (boardCounts.get(b.key) ?? 0) - (boardCounts.get(a.key) ?? 0));
  }, [boardCounts, catFilter]);

  const activeConnectorsCount = useMemo(
    () => CONNECTORS.filter((c) => (boardCounts.get(c.key) ?? 0) > 0).length,
    [boardCounts],
  );

  // Tactile 2.5D clay card surface with specular top highlight + multi-layer depth shadow + hover lift
  const clay25D = (accentGlow?: string) =>
    cn(
      'relative overflow-hidden rounded-[26px] border p-5 transition-all duration-300 hover:-translate-y-1',
      isDark
        ? 'bg-[#101a1a]/90 border-white/[0.09] shadow-[0_20px_42px_rgba(0,0,0,0.48),0_4px_12px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.12)] hover:border-white/[0.16]'
        : 'bg-white/90 border-white shadow-[0_20px_38px_rgba(15,23,42,0.09),0_5px_14px_rgba(15,23,42,0.05),inset_0_2px_0_rgba(255,255,255,1)]',
      accentGlow,
    );

  const clayInset = cn(
    'rounded-[18px] border p-3.5',
    isDark
      ? 'bg-black/25 border-white/[0.07] shadow-[inset_0_2px_8px_rgba(0,0,0,0.4)]'
      : 'bg-slate-50/90 border-slate-200/70 shadow-[inset_0_2px_6px_rgba(15,23,42,0.04)]',
  );

  return (
    <div className="lg:pl-60 min-h-screen flex flex-col">
      <TopBar
        title="About Lunova"
        subtitle="Full-canvas 2.5D architecture map — live connectors, pipeline stages & AI agent reference"
      />

      {/* Full-bleed asymmetric 12-column 2.5D Bento Canvas */}
      <div className="w-full px-4 sm:px-6 lg:px-7 py-5 grid grid-cols-12 gap-4 auto-rows-min">

        {/* ── BLOCK 1 (7 cols): Hero 2.5D Clay Showcase ─────────────────────── */}
        <section
          className={cn(
            'col-span-12 xl:col-span-7',
            clay25D(),
          )}
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(circle at 88% 18%, rgba(20,184,166,0.22), transparent 52%), radial-gradient(circle at 12% 90%, rgba(56,189,248,0.14), transparent 50%)'
              : 'radial-gradient(circle at 88% 18%, rgba(45,212,191,0.22), transparent 52%), radial-gradient(circle at 12% 90%, rgba(56,189,248,0.16), transparent 50%)',
          }}
        >
          <div className="flex items-center gap-5 flex-wrap sm:flex-nowrap h-full">
            <div className="flex-1 min-w-[240px]">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-full border mb-3 bg-emerald-500/15 text-emerald-400 border-emerald-500/30">
                <Sparkles size={11} /> Local-First Autonomous Job Engine
              </div>
              <h2
                className={cn(
                  'text-2xl sm:text-3xl font-extrabold font-display tracking-tight leading-tight',
                  isDark ? 'text-white' : 'text-slate-900',
                )}
              >
                Direct-ATS Scouting, Multi-Resume Matching &amp; Autonomous Applying.
              </h2>
              <p
                className={cn(
                  'text-xs sm:text-sm mt-3 leading-relaxed',
                  isDark ? 'text-slate-300' : 'text-slate-600',
                )}
              >
                Lunova skips job-board middlemen and talks straight to{' '}
                <strong>{CONNECTORS.length} direct ATS APIs</strong> across{' '}
                <strong>{boards.length.toLocaleString()} company boards</strong>. Every opening is scored,
                paired with your strongest resume track (<code>SDE</code>, <code>AI</code>, or <code>NewGrad</code>),
                filled via Playwright + local Ollama LLM, safely handed off on CAPTCHAs, and synced live with Gmail.
              </p>
              <div className="flex flex-wrap gap-2 mt-4">
                {['NestJS :3000', 'React + Vite :5173', 'Playwright', 'Ollama qwen3:8b', 'Gmail IMAP'].map((tag) => (
                  <span
                    key={tag}
                    className={cn(
                      'text-[11px] font-mono font-semibold px-2.5 py-1 rounded-xl border',
                      isDark
                        ? 'bg-white/[0.05] border-white/[0.1] text-slate-200'
                        : 'bg-white border-slate-200 text-slate-700 shadow-sm',
                    )}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            {/* Floating 2.5D Clay Rocket Mascot */}
            <div className="flex-shrink-0 mx-auto sm:mx-0">
              <div
                className={cn(
                  'w-32 h-32 sm:w-36 sm:h-36 rounded-[28px] p-3 flex items-center justify-center -rotate-3 hover:rotate-0 transition-transform duration-300 animate-float',
                  isDark
                    ? 'bg-gradient-to-br from-emerald-500/20 to-cyan-500/15 border border-emerald-400/30 shadow-[0_22px_38px_rgba(16,185,129,0.28),inset_0_2px_0_rgba(255,255,255,0.2)]'
                    : 'bg-gradient-to-br from-white to-emerald-50 border border-white shadow-[0_22px_36px_rgba(16,185,129,0.22),inset_0_2px_0_rgba(255,255,255,1)]',
                )}
              >
                <img src="/clay/rocket.png" alt="Lunova Rocket" className="w-full h-full object-contain drop-shadow-xl" />
              </div>
            </div>
          </div>
        </section>

        {/* ── BLOCK 2 (5 cols): 2x2 Tactile 2.5D Live Stat Cubes ───────────── */}
        <section className="col-span-12 xl:col-span-5 grid grid-cols-2 gap-4">
          {[
            {
              label: 'Active Connectors',
              value: `${activeConnectorsCount}/${CONNECTORS.length}`,
              sub: 'Direct ATS & Cloud APIs',
              icon: Plug,
              grad: isDark
                ? 'from-cyan-500/20 via-cyan-500/5 to-transparent border-cyan-500/25'
                : 'from-cyan-50 via-white to-white border-cyan-200/80',
              text: isDark ? 'text-cyan-300' : 'text-cyan-700',
              tilt: '-rotate-1',
            },
            {
              label: 'Company Boards',
              value: boards.length.toLocaleString(),
              sub: 'Seeded & refreshed live',
              icon: Globe,
              grad: isDark
                ? 'from-emerald-500/20 via-emerald-500/5 to-transparent border-emerald-500/25'
                : 'from-emerald-50 via-white to-white border-emerald-200/80',
              text: isDark ? 'text-emerald-300' : 'text-emerald-700',
              tilt: 'rotate-1',
            },
            {
              label: 'Open Jobs Scanned',
              value: (matchesResult?.totalJobsScanned ?? 0).toLocaleString(),
              sub: 'Normalized in Scout',
              icon: Radar,
              grad: isDark
                ? 'from-violet-500/20 via-violet-500/5 to-transparent border-violet-500/25'
                : 'from-violet-50 via-white to-white border-violet-200/80',
              text: isDark ? 'text-violet-300' : 'text-violet-700',
              tilt: 'rotate-1',
            },
            {
              label: 'Tracked in Ledger',
              value: entries.length.toLocaleString(),
              sub: 'Unified across all tracks',
              icon: Database,
              grad: isDark
                ? 'from-amber-500/20 via-amber-500/5 to-transparent border-amber-500/25'
                : 'from-amber-50 via-white to-white border-amber-200/80',
              text: isDark ? 'text-amber-300' : 'text-amber-700',
              tilt: '-rotate-1',
            },
          ].map((s) => (
            <div
              key={s.label}
              className={cn(
                clay25D(),
                'bg-gradient-to-br flex flex-col justify-between hover:rotate-0',
                s.grad,
                s.tilt,
              )}
            >
              <div className="flex items-center justify-between">
                <span className={cn('text-[11px] font-bold uppercase tracking-wider', isDark ? 'text-slate-400' : 'text-slate-500')}>
                  {s.label}
                </span>
                <div
                  className={cn(
                    'w-8 h-8 rounded-xl flex items-center justify-center border',
                    isDark ? 'bg-black/30 border-white/10' : 'bg-white border-slate-200/80 shadow-sm',
                    s.text,
                  )}
                >
                  <s.icon size={15} />
                </div>
              </div>
              <div className="mt-3">
                <div className={cn('text-2xl sm:text-3xl font-extrabold font-mono-num', s.text)}>
                  {s.value}
                </div>
                <div className={cn('text-[11px] mt-0.5', isDark ? 'text-slate-400' : 'text-slate-500')}>
                  {s.sub}
                </div>
              </div>
            </div>
          ))}
        </section>

        {/* ── ROW 2 (Asymmetric 4 + 5 + 3): Pipeline Stages 01 & 02 + Live Engine ── */}
        <article
          className={cn('col-span-12 md:col-span-6 xl:col-span-4', clay25D())}
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(circle at 100% 0%, rgba(6,182,212,0.16), transparent 55%)'
              : 'radial-gradient(circle at 100% 0%, rgba(6,182,212,0.12), transparent 55%)',
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shadow-inner">
                <Radar size={18} />
              </div>
              <div>
                <span className="text-[10px] font-mono font-bold text-cyan-400 block">STAGE 01</span>
                <h3 className={cn('text-sm font-extrabold', isDark ? 'text-white' : 'text-slate-900')}>
                  Scout Discovery
                </h3>
              </div>
            </div>
            <code className={cn('text-[10px] px-2 py-0.5 rounded-lg font-mono', isDark ? 'bg-white/[0.06] text-slate-300' : 'bg-slate-100 text-slate-600')}>
              src/scout/
            </code>
          </div>
          <p className={cn('text-xs leading-relaxed mb-2.5', isDark ? 'text-slate-300' : 'text-slate-600')}>
            Polls 21 direct-ATS connectors with 8 concurrent workers, round-robin interleaved per ATS host to stay fast and avoid rate limits.
          </p>
          <ul className={cn('text-[11px] space-y-1.5 list-disc pl-4', isDark ? 'text-slate-400' : 'text-slate-600')}>
            <li>Normalizes into <code>JobListing</code> (title, company, location, description, applyUrl).</li>
            <li>Detects new, updated, and closed postings automatically.</li>
            <li>Streams live <code>boardsCompleted / boardsTotal</code> progress to Dashboard.</li>
          </ul>
        </article>

        <article
          className={cn('col-span-12 md:col-span-6 xl:col-span-5', clay25D())}
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(circle at 100% 0%, rgba(139,92,246,0.18), transparent 55%)'
              : 'radial-gradient(circle at 100% 0%, rgba(139,92,246,0.12), transparent 55%)',
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-violet-500/15 border border-violet-500/30 text-violet-400 flex items-center justify-center shadow-inner">
                <Compass size={18} />
              </div>
              <div>
                <span className="text-[10px] font-mono font-bold text-violet-400 block">STAGE 02</span>
                <h3 className={cn('text-sm font-extrabold', isDark ? 'text-white' : 'text-slate-900')}>
                  Compass &amp; Multi-Profile Router
                </h3>
              </div>
            </div>
            <code className={cn('text-[10px] px-2 py-0.5 rounded-lg font-mono', isDark ? 'bg-white/[0.06] text-slate-300' : 'bg-slate-100 text-slate-600')}>
              src/compass/
            </code>
          </div>
          <p className={cn('text-xs leading-relaxed mb-2.5', isDark ? 'text-slate-300' : 'text-slate-600')}>
            Hard-filters ineligible listings and pairs every matching opening with your highest-fit resume track before queuing.
          </p>
          <ul className={cn('text-[11px] space-y-1.5 list-disc pl-4', isDark ? 'text-slate-400' : 'text-slate-600')}>
            <li>Drops non-US locations, Senior/Staff/Principal/Manager/Intern titles, ITAR contractors, aggregators, MAANG/Stripe manual list, and jobs &gt;60d old.</li>
            <li><code>selectBestProfileForJob()</code> compares the JD to all auto-apply profiles and tags <strong>SDE</strong>, <strong>AI</strong>, <strong>NewGrad</strong>, or <strong>General</strong>.</li>
          </ul>
        </article>

        {/* Live Engine 2.5D Mini-Card */}
        <article
          className={cn('col-span-12 xl:col-span-3 flex flex-col justify-between', clay25D())}
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(circle at 50% 0%, rgba(16,185,129,0.2), transparent 60%)'
              : 'radial-gradient(circle at 50% 0%, rgba(16,185,129,0.14), transparent 60%)',
          }}
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white p-1.5 flex-shrink-0 shadow-[0_10px_20px_rgba(16,185,129,0.25)] rotate-3">
              <img src="/clay/autopilot.png" alt="Autopilot" className="w-full h-full object-contain" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">Live Engine</span>
              <h3 className={cn('text-sm font-extrabold truncate', isDark ? 'text-white' : 'text-slate-900')}>
                {autopilot?.state ?? 'IDLE'} · {autopilot?.dailyCampaign?.phase ?? 'READY'}
              </h3>
            </div>
          </div>
          <div className={cn(clayInset, 'mt-3 space-y-1.5 font-mono text-[11px]')}>
            <div className="flex justify-between">
              <span className="text-slate-400">Profiles</span>
              <span className="font-bold text-emerald-400">{profiles.length} active</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Heap</span>
              <span className={isDark ? 'text-slate-200' : 'text-slate-700'}>4 GB Node</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">LLM</span>
              <span className="text-cyan-400">qwen3:8b</span>
            </div>
          </div>
        </article>

        {/* ── ROW 3 (Asymmetric 3 + 5 + 4): Stages 03, 04, 05 ──────────────── */}
        <article
          className={cn('col-span-12 md:col-span-6 xl:col-span-3', clay25D())}
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(circle at 0% 100%, rgba(245,158,11,0.16), transparent 55%)'
              : 'radial-gradient(circle at 0% 100%, rgba(245,158,11,0.12), transparent 55%)',
          }}
        >
          <div className="flex items-center gap-2.5 mb-2.5">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center">
              <Filter size={18} />
            </div>
            <div>
              <span className="text-[10px] font-mono font-bold text-amber-400 block">STAGE 03</span>
              <h3 className={cn('text-sm font-extrabold', isDark ? 'text-white' : 'text-slate-900')}>
                Vigil &amp; Caps
              </h3>
            </div>
          </div>
          <ul className={cn('text-[11px] space-y-1.5 list-disc pl-4', isDark ? 'text-slate-400' : 'text-slate-600')}>
            <li>Dedupes by <code>jobListingId</code> + normalized <code>applyUrl</code> against Ledger.</li>
            <li>Enforces <code>minFitScore</code> &amp; 4/month company cap (routes overflow to <strong>Waiting for Cap Reset</strong>).</li>
            <li>Separate <strong>Scout</strong> &amp; <strong>Apply</strong> buttons on Dashboard.</li>
          </ul>
        </article>

        <article
          className={cn('col-span-12 md:col-span-6 xl:col-span-5', clay25D())}
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(circle at 90% 90%, rgba(16,185,129,0.18), transparent 55%)'
              : 'radial-gradient(circle at 90% 90%, rgba(16,185,129,0.12), transparent 55%)',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 mb-2.5">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                <Bot size={18} />
              </div>
              <div>
                <span className="text-[10px] font-mono font-bold text-emerald-400 block">STAGE 04</span>
                <h3 className={cn('text-sm font-extrabold', isDark ? 'text-white' : 'text-slate-900')}>
                  Pilot, Oracle &amp; Recall Form Filler
                </h3>
              </div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-white p-1 flex-shrink-0 shadow-md -rotate-3 hidden sm:flex items-center justify-center">
              <img src="/clay/vault.png" alt="Answer Vault" className="w-full h-full object-contain" />
            </div>
          </div>
          <ul className={cn('text-[11px] space-y-1.5 list-disc pl-4', isDark ? 'text-slate-400' : 'text-slate-600')}>
            <li>Playwright opens the direct ATS URL, uploads the matched <code>Resume.pdf</code>, and fills contact, education, F-1 STEM OPT work-auth &amp; EEO fields.</li>
            <li><strong>Recall</strong> answers known questions instantly; <strong>Oracle</strong> (local Ollama <code>qwen3:8b</code> + Claude fallback) handles novel screening prompts.</li>
            <li><strong>CAPTCHA-only handoff:</strong> visible challenges route to <strong>Action Needed</strong> with 1-click <strong>Open Filled Form</strong>.</li>
          </ul>
        </article>

        <article
          className={cn('col-span-12 xl:col-span-4', clay25D())}
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(circle at 90% 10%, rgba(99,102,241,0.18), transparent 55%)'
              : 'radial-gradient(circle at 90% 10%, rgba(99,102,241,0.12), transparent 55%)',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 mb-2.5">
              <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center">
                <MailCheck size={18} />
              </div>
              <div>
                <span className="text-[10px] font-mono font-bold text-indigo-400 block">STAGE 05</span>
                <h3 className={cn('text-sm font-extrabold', isDark ? 'text-white' : 'text-slate-900')}>
                  Ledger &amp; Gmail Sync
                </h3>
              </div>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-white p-1 flex-shrink-0 shadow-md rotate-3 hidden sm:flex items-center justify-center">
              <img src="/clay/streak.png" alt="Streak" className="w-full h-full object-contain" />
            </div>
          </div>
          <ul className={cn('text-[11px] space-y-1.5 list-disc pl-4', isDark ? 'text-slate-400' : 'text-slate-600')}>
            <li>All resume tracks log under the primary profile ID so dedup, caps, and analytics stay unified.</li>
            <li>IMAP Gmail Sync automatically parses employer confirmations, interview invites, and rejections.</li>
          </ul>
        </article>

        {/* ── ROW 4 LEFT (8 cols): Full 21 Connectors Bento Mosaic ─────────── */}
        <section className={cn('col-span-12 xl:col-span-8', clay25D())}>
          <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 flex items-center justify-center">
                <Plug size={17} />
              </div>
              <div>
                <h3 className={cn('text-base font-extrabold', isDark ? 'text-white' : 'text-slate-900')}>
                  All {CONNECTORS.length} Live ATS Connectors
                </h3>
                <p className={cn('text-[11px]', isDark ? 'text-slate-400' : 'text-slate-500')}>
                  Live board counts pulled from <code className="font-mono">/scout/boards</code>
                </p>
              </div>
            </div>

            {/* Category filter pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['ALL', 'Direct ATS API', 'Enterprise Cloud', 'Curated Direct Feed'] as const).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCatFilter(cat)}
                  className={cn(
                    'text-[11px] font-bold px-3 py-1 rounded-full border transition-all cursor-pointer',
                    catFilter === cat
                      ? isDark
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 shadow-[0_4px_12px_rgba(34,211,238,0.2)]'
                        : 'bg-cyan-600 text-white border-cyan-600 shadow-sm'
                      : isDark
                        ? 'bg-white/[0.04] text-slate-400 border-white/[0.08] hover:text-white'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50',
                  )}
                >
                  {cat === 'ALL' ? `All (${CONNECTORS.length})` : cat}
                </button>
              ))}
            </div>
          </div>

          {/* Staggered asymmetric mosaic inside connectors card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            {filteredConnectors.map((conn, idx) => {
              const count = boardCounts.get(conn.key) ?? 0;
              const isWide = conn.featured && catFilter === 'ALL';
              const spanCls = isWide
                ? idx % 2 === 0
                  ? 'lg:col-span-3'
                  : 'lg:col-span-3'
                : 'lg:col-span-2';

              const badgeCls =
                conn.category === 'Enterprise Cloud'
                  ? isDark
                    ? 'bg-violet-500/15 text-violet-300 border-violet-500/30'
                    : 'bg-violet-50 text-violet-700 border-violet-200'
                  : conn.category === 'Curated Direct Feed'
                    ? isDark
                      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                    : isDark
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200';

              return (
                <div
                  key={conn.key}
                  className={cn(
                    spanCls,
                    'rounded-[20px] p-3.5 border flex flex-col justify-between gap-2 transition-all duration-200 hover:-translate-y-0.5',
                    isDark
                      ? isWide
                        ? 'bg-gradient-to-br from-white/[0.06] to-white/[0.02] border-white/[0.12] shadow-[0_10px_24px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.1)]'
                        : 'bg-white/[0.025] border-white/[0.07] hover:border-white/[0.14]'
                      : isWide
                        ? 'bg-gradient-to-br from-white to-slate-50/90 border-slate-200/90 shadow-[0_8px_20px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,1)]'
                        : 'bg-white/80 border-slate-200/70 hover:border-slate-300',
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={cn('text-sm font-extrabold truncate', isDark ? 'text-white' : 'text-slate-900')}>
                        {conn.name}
                      </span>
                      <span
                        className={cn(
                          'text-[11px] font-mono-num font-extrabold px-2.5 py-0.5 rounded-full flex-shrink-0',
                          count > 0
                            ? isDark
                              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                              : 'bg-cyan-50 text-cyan-700 border border-cyan-200'
                            : isDark
                              ? 'bg-white/5 text-slate-500'
                              : 'bg-slate-100 text-slate-400',
                        )}
                      >
                        {count}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                      <code
                        className={cn(
                          'text-[10px] px-1.5 py-0.5 rounded-md font-mono',
                          isDark ? 'bg-black/30 text-slate-300' : 'bg-slate-100 text-slate-600',
                        )}
                      >
                        {conn.key}
                      </code>
                      <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-md border', badgeCls)}>
                        {conn.category}
                      </span>
                    </div>

                    <p className={cn('text-[11px] mt-2 leading-relaxed', isDark ? 'text-slate-400' : 'text-slate-600')}>
                      {conn.description}
                    </p>
                  </div>

                  <p
                    className={cn(
                      'text-[10px] pt-2 border-t leading-snug',
                      isDark ? 'border-white/[0.06] text-slate-500' : 'border-slate-100 text-slate-500',
                    )}
                  >
                    <strong className={isDark ? 'text-slate-300' : 'text-slate-700'}>Top:</strong> {conn.examples}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* ── ROW 4 RIGHT (4 cols): Stacked Multi-Resume + AI Agent Map ────── */}
        <div className="col-span-12 xl:col-span-4 flex flex-col gap-4">
          {/* Multi-Resume Profiles Card */}
          <section className={clay25D()}>
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-400 flex items-center justify-center">
                <Layers size={15} />
              </div>
              <h3 className={cn('text-sm font-extrabold', isDark ? 'text-white' : 'text-slate-900')}>
                4 Resume Profiles (Always Uploaded as <code>Resume.pdf</code>)
              </h3>
            </div>
            <div className="space-y-2.5">
              {[
                {
                  label: 'SDE (Main)',
                  path: 'data/resumes/SDE Resume/Resume.pdf',
                  auto: true,
                  ring: 'border-l-4 border-l-cyan-400',
                  note: 'Default for Backend, Full-Stack & Distributed Systems.',
                },
                {
                  label: 'AI',
                  path: 'data/resumes/AI Resume/Resume.pdf',
                  auto: true,
                  ring: 'border-l-4 border-l-violet-400',
                  note: 'Applied AI, LLM, Agentic Systems, RAG & ML Platform.',
                },
                {
                  label: 'NewGrad',
                  path: 'data/resumes/NewGrad Resume/Resume.pdf',
                  auto: true,
                  ring: 'border-l-4 border-l-emerald-400',
                  note: 'Early Career, University Grad & 0–18 month SWE.',
                },
                {
                  label: 'Network (NDE)',
                  path: 'data/resumes/NDE Resume/Resume.pdf',
                  auto: false,
                  ring: 'border-l-4 border-l-slate-500',
                  note: 'Personal use only (autoApplyEnabled: false).',
                },
              ].map((p) => (
                <div key={p.label} className={cn(clayInset, p.ring, 'py-2.5')}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn('text-xs font-extrabold', isDark ? 'text-white' : 'text-slate-900')}>
                      {p.label}
                    </span>
                    <span
                      className={cn(
                        'text-[10px] font-bold px-2 py-0.5 rounded-full',
                        p.auto
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-slate-500/20 text-slate-400',
                      )}
                    >
                      {p.auto ? 'Auto-Apply' : 'Manual Only'}
                    </span>
                  </div>
                  <code className={cn('block text-[10px] font-mono mt-1 truncate', isDark ? 'text-cyan-300/80' : 'text-cyan-700')}>
                    {p.path}
                  </code>
                  <p className={cn('text-[11px] mt-0.5', isDark ? 'text-slate-400' : 'text-slate-600')}>
                    {p.note}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* AI Agent & Developer Quick Reference Card */}
          <section
            className={clay25D()}
            style={{
              backgroundImage: isDark
                ? 'radial-gradient(circle at 100% 100%, rgba(245,158,11,0.14), transparent 55%)'
                : 'radial-gradient(circle at 100% 100%, rgba(245,158,11,0.10), transparent 55%)',
            }}
          >
            <div className="flex items-center gap-2 mb-3">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center">
                <Terminal size={15} />
              </div>
              <div>
                <h3 className={cn('text-sm font-extrabold', isDark ? 'text-white' : 'text-slate-900')}>
                  AI Agent &amp; Dev Cheat Sheet
                </h3>
                <p className={cn('text-[10px]', isDark ? 'text-slate-400' : 'text-slate-500')}>
                  Everything an incoming agent needs to navigate Lunova
                </p>
              </div>
            </div>

            <div className="space-y-2.5 text-[11px]">
              <div className={clayInset}>
                <div className="flex items-center gap-1.5 font-bold text-cyan-400 mb-1">
                  <FileText size={12} /> Local JSON Persistence
                </div>
                <div className={cn('font-mono text-[10px] space-y-0.5', isDark ? 'text-slate-300' : 'text-slate-700')}>
                  <div>backend/data/scout.json (boards + 200k+ jobs)</div>
                  <div>backend/data/ledger.json (unified history)</div>
                  <div>backend/data/deferred.json (cap wait + filters)</div>
                  <div>backend/data/persona.json &amp; recall.json</div>
                  <div>data/application-qa-bank.md (master Q&amp;A)</div>
                </div>
              </div>

              <div className={clayInset}>
                <div className="flex items-center gap-1.5 font-bold text-violet-400 mb-1">
                  <GitBranch size={12} /> Key REST Endpoints
                </div>
                <div className={cn('font-mono text-[10px] space-y-0.5', isDark ? 'text-slate-300' : 'text-slate-700')}>
                  <div>POST /scout/boards/refresh-all</div>
                  <div>GET  /compass/matches?candidateProfileId=...</div>
                  <div>POST /pilot/autopilot/launch</div>
                  <div>POST /pilot/runs/open-for-user</div>
                  <div>POST /ledger/email-sync/run</div>
                </div>
              </div>

              <div className={clayInset}>
                <div className="flex items-center gap-1.5 font-bold text-amber-400 mb-1">
                  <ShieldCheck size={12} /> Safety Invariants
                </div>
                <ul className={cn('space-y-1 text-[11px]', isDark ? 'text-slate-300' : 'text-slate-700')}>
                  <li>• <strong>Never bypass CAPTCHAs</strong> → route to Action Needed.</li>
                  <li>• <strong>Zero LinkedIn bots</strong> → direct company ATS only.</li>
                  <li>• <strong>Run backend with 4GB heap:</strong> <code>node --max-old-space-size=4096 dist/main.js</code>.</li>
                </ul>
              </div>

              <div className={clayInset}>
                <div className="flex items-center gap-1.5 font-bold text-emerald-400 mb-1">
                  <Cpu size={12} /> Add a New Connector (4 Steps)
                </div>
                <p className={cn('text-[10px] leading-relaxed', isDark ? 'text-slate-300' : 'text-slate-700')}>
                  1) Implement <code>IJobBoardConnector</code> in <code>scout/connectors/</code> →
                  2) Add enum in <code>scout.enums.ts</code> →
                  3) Register in <code>ScoutModule</code> &amp; <code>ScoutService</code> →
                  4) Seed boards in <code>scout-seed.util.ts</code>.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
