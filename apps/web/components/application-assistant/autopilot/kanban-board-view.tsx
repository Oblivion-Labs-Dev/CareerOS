"use client";

import { useMemo } from "react";
import { CompanyAvatar } from "@/components/ui/company-avatar";
import type { AutopilotJobRow } from "./job-types";
import styles from "./kanban-board-view.module.css";

interface ColumnDef {
  id: string;
  title: string;
  dotColor: string;
  statuses: Set<string>;
}

const COLUMNS: ColumnDef[] = [
  {
    id: "queued",
    title: "Queued",
    dotColor: "#38bdf8",
    statuses: new Set(["QUEUED", "DISCOVERED", "SCORED"]),
  },
  {
    id: "review",
    title: "In Review & Manual",
    dotColor: "#f5b544",
    statuses: new Set(["NEEDS_REVIEW", "MANUAL_REVIEW", "FAILED"]),
  },
  {
    id: "applying",
    title: "Applying & Staged",
    dotColor: "#a78bfa",
    statuses: new Set(["APPLYING", "STAGED"]),
  },
  {
    id: "submitted",
    title: "Submitted",
    dotColor: "#34d399",
    statuses: new Set(["SUBMITTED", "UNVERIFIED"]),
  },
];

export function KanbanBoardView({
  jobs,
  onDetails,
}: {
  jobs: AutopilotJobRow[];
  onDetails: (job: AutopilotJobRow) => void;
}) {
  const buckets = useMemo(() => {
    const grouped: Record<string, AutopilotJobRow[]> = {
      queued: [],
      review: [],
      applying: [],
      submitted: [],
    };
    for (const job of jobs) {
      const st = String(job.status || "").toUpperCase();
      const col = COLUMNS.find((c) => c.statuses.has(st));
      if (col) grouped[col.id].push(job);
    }
    return grouped;
  }, [jobs]);

  return (
    <div className={styles.board} aria-label="Applications Kanban board">
      {COLUMNS.map((col) => {
        const items = buckets[col.id] ?? [];
        return (
          <section key={col.id} className={styles.column} aria-label={col.title}>
            <header className={styles.colHeader}>
              <div className={styles.colTitleWrap}>
                <span className={styles.colDot} style={{ background: col.dotColor }} aria-hidden="true" />
                <h3 className={styles.colTitle}>{col.title}</h3>
              </div>
              <span className={styles.colCount}>{items.length}</span>
            </header>

            <div className={styles.colBody}>
              {items.length === 0 ? (
                <div className={styles.emptyCol}>No roles in {col.title.toLowerCase()}</div>
              ) : (
                items.slice(0, 30).map((job) => {
                  const score =
                    typeof job.matchScore === "number" && Number.isFinite(job.matchScore)
                      ? Math.round(job.matchScore)
                      : null;
                  return (
                    <button
                      key={job.id}
                      type="button"
                      className={styles.card}
                      data-card-variant="lab"
                      data-job-id={job.id}
                      onClick={() => onDetails(job)}
                    >
                      <div className={styles.cardTop}>
                        <CompanyAvatar name={job.company || "?"} size={26} />
                        <span className={styles.company}>{job.company || "Unknown company"}</span>
                        {score !== null ? <span className={styles.score}>{score}%</span> : null}
                      </div>
                      <p className={styles.jobTitle}>{job.title || "Unknown role"}</p>
                      <div className={styles.cardFooter}>
                        <span className={styles.location}>{job.location || "Location unlisted"}</span>
                        <span>{job.status}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
