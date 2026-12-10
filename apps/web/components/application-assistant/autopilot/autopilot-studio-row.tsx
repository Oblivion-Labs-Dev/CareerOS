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
          <div className={styles.mascot}>
            <img src="/clay/autopilot.png" alt="" aria-hidden="true" className={styles.mascotImg} />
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
            <span className={styles.stripLbl}>In Review</span>
          </div>
          <div className={styles.stripCell}>
            <span className={styles.stripVal} style={{ color: "var(--ai, #9365f5)" }}>
              {manualCount.toLocaleString()}
            </span>
            <span className={styles.stripLbl}>Manual</span>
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

      <section className={`clay-panel ${styles.panel}`} aria-label="30-Day Activity">
        <div className={styles.top}>
          <div className={styles.mascot}>
            <img src="/clay/streak.png" alt="" aria-hidden="true" className={styles.mascotImg} />
          </div>
          <div className={styles.topCopy}>
            <h3 className={styles.panelTitle}>30-Day Activity</h3>
            <p className={styles.panelSub}>
              Dated submissions from the recent sample ({activeDays} active day{activeDays === 1 ? "" : "s"})
            </p>
          </div>
          <span className={styles.pill}>{windowSubmissions} recent</span>
        </div>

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
      </section>
    </div>
  );
}
