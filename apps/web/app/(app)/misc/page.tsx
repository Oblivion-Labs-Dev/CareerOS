"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AgentProvidersCard } from "@/components/diagnostic/agent-providers-card";
import styles from "./misc.module.css";

type MiscTabId =
  | "stories"
  | "resume-tools"
  | "cover-letters"
  | "outreach"
  | "markets"
  | "prep"
  | "diagnostics";

interface ToolCard {
  title: string;
  description: string;
  href: string;
  cta: string;
  tag: string;
  art?: string;
}

const TABS: { id: MiscTabId; label: string; blurb: string; cards: ToolCard[] }[] = [
  {
    id: "stories",
    label: "Story Corpus",
    blurb: "Evidence-backed accomplishments and metrics that power truthful resume tailoring and screening answers.",
    cards: [
      {
        title: "Story Corpus & Evidence Map",
        description: "Manage your verified accomplishments, impact metrics, and skill tags used for grounded tailoring.",
        href: "/resume-corpus",
        cta: "Open Story Corpus →",
        tag: "Evidence",
        art: "/clay/vault.png",
      },
      {
        title: "Profile & Experience History",
        description: "Edit role descriptions, education rows, and application details used by Autopilot.",
        href: "/profile",
        cta: "Open Profile →",
        tag: "Core Profile",
        art: "/clay/streak.png",
      },
    ],
  },
  {
    id: "resume-tools",
    label: "Resume Tools",
    blurb: "Scan, compile, tailor, and manage uploaded resume documents without altering existing workflows.",
    cards: [
      {
        title: "Resume Scanner",
        description: "Inspect ATS readability, keyword coverage, and section structure against target job postings.",
        href: "/resume-scanner",
        cta: "Open Scanner →",
        tag: "ATS Check",
        art: "/clay/autopilot.png",
      },
      {
        title: "Resume Studio",
        description: "Tailor and preview role-specific resume drafts grounded strictly in your saved evidence.",
        href: "/profile/resume-studio",
        cta: "Open Studio →",
        tag: "Tailoring",
        art: "/clay/rocket.png",
      },
      {
        title: "Resume Compiler",
        description: "Compile clean formatted PDFs from structured profile and story corpus data.",
        href: "/profile/resume-compiler",
        cta: "Open Compiler →",
        tag: "Export",
      },
      {
        title: "Documents Library",
        description: "Upload default resumes and manage multiple tailored resume profiles.",
        href: "/resumes",
        cta: "Open Documents →",
        tag: "Storage",
      },
    ],
  },
  {
    id: "cover-letters",
    label: "Cover Letters",
    blurb: "Draft and refine tailored cover letters grounded in your real experience.",
    cards: [
      {
        title: "Cover Letter Studio",
        description: "Generate, review, and export company-specific cover letters when ATS forms require one.",
        href: "/cover-letters",
        cta: "Open Cover Letters →",
        tag: "Writing",
        art: "/clay/vault.png",
      },
    ],
  },
  {
    id: "outreach",
    label: "Referrals & Outreach",
    blurb: "Manage warm referrals, recruiter threads, networking contacts, and cold outreach.",
    cards: [
      {
        title: "Referrals CRM",
        description: "Track referral requests, contacts at target companies, and follow-up timing.",
        href: "/referrals",
        cta: "Open Referrals →",
        tag: "Warm Intros",
        art: "/clay/rocket.png",
      },
      {
        title: "Recruiter Outreach",
        description: "View and coordinate recruiter conversations and inbound threads.",
        href: "/recruiters",
        cta: "Open Recruiters →",
        tag: "Inbound",
      },
      {
        title: "Relationships & Networking",
        description: "Maintain your engineering network and outreach history.",
        href: "/networking",
        cta: "Open Networking →",
        tag: "Network",
      },
      {
        title: "Outreach Batch Tools",
        description: "Draft and personalize outreach messages grounded in your projects and skills.",
        href: "/apply/outreach",
        cta: "Open Outreach →",
        tag: "Campaigns",
      },
    ],
  },
  {
    id: "markets",
    label: "Companies & Markets",
    blurb: "Explore company career boards, target employers, and regional playbooks.",
    cards: [
      {
        title: "Markets & Job Discovery",
        description: "Inspect live company hiring status, ATS source health, and newly discovered roles.",
        href: "/jobs/markets",
        cta: "Open Markets →",
        tag: "Discovery",
        art: "/clay/autopilot.png",
      },
      {
        title: "Target Companies",
        description: "Track priority employers like Oracle and DocuSign with curated role feeds.",
        href: "/jobs/target-companies",
        cta: "Open Target Companies →",
        tag: "Watchlist",
      },
      {
        title: "Japan Playbook",
        description: "Explore curated Tokyo/Japan SWE opportunities, ranking signals, and local sources.",
        href: "/japan",
        cta: "Open Japan Playbook →",
        tag: "Regional",
        art: "/clay/streak.png",
      },
      {
        title: "Saved Jobs",
        description: "Browse saved and bookmarked opportunities across all boards.",
        href: "/jobs",
        cta: "Open Saved Jobs →",
        tag: "Saved",
      },
    ],
  },
  {
    id: "prep",
    label: "Prep & Benchmarks",
    blurb: "Interview preparation, matcher evaluation benchmarks, and local form test beds.",
    cards: [
      {
        title: "Interview Prep",
        description: "Practice behavioral and technical stories tied to upcoming interviews.",
        href: "/profile/interview-prep",
        cta: "Open Interview Prep →",
        tag: "Prep",
        art: "/clay/streak.png",
      },
      {
        title: "Interviews Tracker",
        description: "Review scheduled interview loops, rounds, and notes.",
        href: "/interviews",
        cta: "Open Interviews →",
        tag: "Pipeline",
      },
      {
        title: "Matcher Benchmark",
        description: "Inspect role-shape scoring precision against benchmark job descriptions.",
        href: "/benchmarks/matcher",
        cta: "Open Benchmark →",
        tag: "Eval",
      },
      {
        title: "Dummy Job Test Bed",
        description: "Safely test form-filling behavior against a local dummy ATS form without external submissions.",
        href: "/dev/dummy-job",
        cta: "Open Test Bed →",
        tag: "Sandbox",
      },
    ],
  },
  {
    id: "diagnostics",
    label: "Diagnostics & Agents",
    blurb: "Inspect local Ollama, agent CLIs (claude, agy, codex), telemetry, and outcome history.",
    cards: [
      {
        title: "System Diagnostics & Telemetry",
        description: "View live service health, run timelines, error ledgers, and alarms.",
        href: "/diagnostic",
        cta: "Open Diagnostics →",
        tag: "Observability",
        art: "/clay/autopilot.png",
      },
      {
        title: "Outcome History & Failure Reasons",
        description: "Audit terminal application outcomes, latency stats, and top missing fields.",
        href: "/diagnostic/history",
        cta: "Open Outcome History →",
        tag: "Audit",
      },
      {
        title: "Progress & Analytics",
        description: "Review funnel conversion, application throughput, and match score trends.",
        href: "/analytics",
        cta: "Open Analytics →",
        tag: "Metrics",
      },
    ],
  },
];

function MiscellaneousInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const requested = searchParams.get("tab") as MiscTabId | null;
  const initialTab = TABS.some((t) => t.id === requested) ? (requested as MiscTabId) : "stories";
  const [activeTab, setActiveTab] = useState<MiscTabId>(initialTab);

  useEffect(() => {
    if (requested && TABS.some((t) => t.id === requested)) {
      setActiveTab(requested);
    }
  }, [requested]);

  const current = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  const selectTab = (id: MiscTabId) => {
    setActiveTab(id);
    router.replace(`/misc?tab=${id}`, { scroll: false });
  };

  return (
    <div className={styles.page}>
      <section className={`clay-panel ${styles.hero}`}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}>CareerOS Workspace Hub</span>
          <h1 className={styles.title}>Miscellaneous Workspace</h1>
          <p className={styles.subtitle}>
            Every specialized CareerOS tool — Story Corpus, Resume Studio, Cover Letters, Referrals, Markets, Interview Prep, and Local Agent Diagnostics — organized cleanly in one hub while keeping all direct routes active.
          </p>
        </div>
        <div className={styles.heroVisual} aria-hidden="true">
          <img src="/clay/vault.png" alt="" className={styles.clayThumb} />
          <img src="/clay/autopilot.png" alt="" className={styles.clayThumb} />
          <img src="/clay/rocket.png" alt="" className={styles.clayThumb} />
          <img src="/clay/streak.png" alt="" className={styles.clayThumb} />
        </div>
      </section>

      <div className={`clay-well ${styles.tabBar}`} role="tablist" aria-label="Miscellaneous workspace sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            className={`${styles.tabBtn} ${activeTab === t.id ? styles.tabBtnActive : ""}`}
            onClick={() => selectTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <p className="muted" style={{ marginBottom: "1rem" }}>{current.blurb}</p>

      {activeTab === "diagnostics" ? (
        <div style={{ marginBottom: "1.25rem" }}>
          <AgentProvidersCard />
        </div>
      ) : null}

      <div className={styles.grid}>
        {current.cards.map((card) => (
          <article key={card.href} className={`clay-card ${styles.card}`}>
            <div>
              <div className={styles.cardTop}>
                <div>
                  <span className={styles.badge}>{card.tag}</span>
                  <h2 className={styles.cardTitle} style={{ marginTop: "0.55rem" }}>{card.title}</h2>
                </div>
                {card.art ? <img src={card.art} alt="" aria-hidden="true" className={styles.cardArt} /> : null}
              </div>
              <p className={styles.cardDesc}>{card.description}</p>
            </div>
            <div className={styles.cardActions}>
              <Link href={card.href} className="btn-primary btn-sm">
                {card.cta}
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function MiscellaneousPage() {
  return (
    <Suspense fallback={<div className={styles.page}><p className="muted">Loading workspace…</p></div>}>
      <MiscellaneousInner />
    </Suspense>
  );
}
