"use client";

import { useMemo } from "react";
import type { AutopilotJobRow } from "./job-types";
import styles from "./autopilot-studio-row.module.css";

export function AutopilotStudioRow({
  isLive,
  opState,
  statusCounts,
  jobs,
  submittedToday,
  liveJob,
}: {
  isLive: boolean;
  opState: string;
  statusCounts: Record<string, number>;
  jobs: AutopilotJobRow[];
  submittedToday: number;
  liveJob?: { company: string; title: string; step?: string } | null;
}) {
  const queuedCount = statusCounts.QUEUED ?? 0;
  const reviewCount = (statusCounts.NEEDS_REVIEW ?? 0) + (statusCounts.STAGED ?? 0);
  const manualCount = statusCounts.MANUAL_REVIEW ?? 0;
  const submittedCount = statusCounts.SUBMITTED ?? 0;

  const { days, activeDays, windowSubmissions } = useMemo(() => {
    const map = new Map<string, number>();
    for (const j of jobs) {
      if (j.status !== "SUBMITTED") continue;
      const raw = j.submittedAt || j.updatedAt;
      if (!raw) continue;
      const key = String(raw).slice(0, 10);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    const today = new Date();
    const list: { date: string; count: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      list.push({ date: key, count: map.get(key) ?? 0 });
    }
    return {
      days: list,
      activeDays: list.filter((d) => d.count > 0).length,
      windowSubmissions: list.reduce((s, d) => s + d.count, 0),
    };
  }, [jobs]);

  const statusText = isLive
    ? opState === "recovering"
      ? "Recovering"
      : "Applying"
    : opState === "paused"
      ? "Paused"
      : "Ready";

  return (
    <div className={styles.row}>
      <section className={`clay-panel ${styles.panel}`} aria-label="Autopilot Studio">
        <div className={styles.top}>
          <div className={`${styles.mascot} ${styles.mascotTeal}`} aria-hidden="true">
            <svg viewBox="0 0 28 28" width="24" height="24" fill="none">
              <circle cx="14" cy="14" r="9.5" stroke="#14b8a6" strokeWidth="1.6" strokeOpacity="0.65" />
              <circle cx="14" cy="14" r="4.5" stroke="#4fd1c5" strokeWidth="1.6" />
              <circle cx="14" cy="14" r="1.8" fill="#4fd1c5" />
              <path d="M14 2v4M14 22v4M2 14h4M22 14h4" stroke="#14b8a6" strokeWidth="1.4" strokeLinecap="round" strokeOpacity="0.7" />
            </svg>
          </div>
          <div className={styles.topCopy}>
            <h3 className={styles.panelTitle}>Autopilot Studio</h3>
            <p className={styles.panelSub}>
              {liveJob ? `Active: ${liveJob.company} — ${liveJob.title}` : "Automated form-filling & safety-gated submission"}
            </p>
          </div>
          <span className={`${styles.pill} ${isLive ? styles.pillLive : ""}`}>
            <span className={styles.pillDot} aria-hidden="true" />
            {statusText}
          </span>
        </div>

        <div className={styles.strip}>
          <div className={styles.stripCell}>
            <span className={styles.stripVal} style={{ color: "var(--accent, #14b8a6)" }}>
              {queuedCount.toLocaleString()}
            </span>
            <span className={styles.stripLbl}>Queued</span>
          </div>
          <div className={styles.stripCell}>
            <span className={styles.stripVal} style={{ color: "var(--warning, #f5b544)" }}>
              {reviewCount.toLocaleString()}
            </span>
            <span className={styles.stripLbl}>Needs Answer</span>
          </div>
          <div className={styles.stripCell}>
            <span className={styles.stripVal} style={{ color: "var(--ai, #9365f5)" }}>
              {manualCount.toLocaleString()}
            </span>
            <span className={styles.stripLbl}>External / Captcha</span>
          </div>
          <div className={styles.stripCell}>
            <span className={styles.stripVal} style={{ color: "var(--success, #34d399)" }}>
              {submittedCount.toLocaleString()}
            </span>
            <span className={styles.stripLbl}>Submitted</span>
          </div>
        </div>

        <div className={styles.stripFooter}>
          <span>{submittedToday} submitted today</span>
          <span>Use Night Batch controls below to start or pause</span>
        </div>
      </section>

      <section className={`clay-panel ${styles.panel}`} aria-label={windowSubmissions > 0 ? "30-Day Activity" : "Pipeline Funnel"}>
        <div className={styles.top}>
          <div className={`${styles.mascot} ${styles.mascotAmber}`} aria-hidden="true">
            <svg viewBox="0 0 28 28" width="23" height="23" fill="none">
              <path d="M4 20 L10 14 L15 17 L24 7" stroke="#f5b544" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="24" cy="7" r="2.3" fill="#34d399" />
              <path d="M4 23h20" stroke="#94a3b8" strokeWidth="1.2" strokeOpacity="0.35" strokeLinecap="round" />
            </svg>
          </div>
          <div className={styles.topCopy}>
            <h3 className={styles.panelTitle}>{windowSubmissions > 0 ? "30-Day Activity" : "Pipeline Conversion"}</h3>
            <p className={styles.panelSub}>
              {windowSubmissions > 0
                ? `Dated submissions from the recent sample (${activeDays} active day${activeDays === 1 ? "" : "s"})`
                : `Live funnel across ${(queuedCount + reviewCount + manualCount + submittedCount).toLocaleString()} tracked roles`}
            </p>
          </div>
          <span className={styles.pill}>{windowSubmissions > 0 ? `${windowSubmissions} recent` : `${submittedCount} submitted`}</span>
        </div>

        {windowSubmissions > 0 ? (
          <>
            <div className={styles.heatmapGrid} role="img" aria-label="30-day submission intensity grid">
              {days.map((d) => {
                const cls =
                  d.count >= 4
                    ? styles.heatHigh
                    : d.count >= 2
                      ? styles.heatMed
                      : d.count >= 1
                        ? styles.heatLow
                        : "";
                return (
                  <span
                    key={d.date}
                    className={`${styles.heatCell} ${cls}`}
                    title={`${d.date}: ${d.count} submission${d.count === 1 ? "" : "s"}`}
                  />
                );
              })}
            </div>
            <div className={styles.stripFooter}>
              <span>30 days ago</span>
              <span>Today</span>
            </div>
          </>
        ) : (
          <div className={styles.funnelBars} role="img" aria-label="Application pipeline funnel">
            {[
              { label: "Queued", count: queuedCount, color: "#14b8a6" },
              { label: "External / Captcha", count: manualCount, color: "#9365f5" },
              { label: "Needs Answer", count: reviewCount, color: "#f5b544" },
              { label: "Submitted", count: submittedCount, color: "#34d399" },
            ].map((stage) => {
              const total = Math.max(queuedCount + reviewCount + manualCount + submittedCount, 1);
              const pct = stage.count > 0 ? Math.max(6, Math.round((stage.count / total) * 100)) : 0;
              return (
                <div key={stage.label} className={styles.funnelRow}>
                  <span className={styles.funnelLabel}>{stage.label}</span>
                  <div className={styles.funnelTrack}>
                    <div className={styles.funnelFill} style={{ width: `${pct}%`, background: stage.color }} />
                  </div>
                  <span className={styles.funnelCount}>{stage.count.toLocaleString()}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
