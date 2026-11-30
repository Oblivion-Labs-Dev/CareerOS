"use client";

import { useEffect, useState } from "react";
import type { AutopilotJobRow } from "./job-types";
import styles from "./lab-application-card.module.css";

type LevelsPay = {
  status: "ok" | "no_data" | "error";
  reason?: string;
  url?: string;
  location?: string;
  level?: string | null;
  levelName?: string | null;
  median?: number | null;
  p10?: number | null;
  p90?: number | null;
};

const usd = (n?: number | null) => (typeof n === "number" ? `$${Math.round(n / 1000)}k` : null);

/** Levels.fyi pay for this job; fetched only when its details open (free tier is rate limited). */
export function LevelsFyiPay({ job }: { job: AutopilotJobRow }) {
  const [pay, setPay] = useState<LevelsPay | null>(null);
  useEffect(() => {
    if (!job.company || !job.title) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ company: job.company, title: job.title, location: job.location || "" });
    setPay(null);
    fetch(`/api/backend/levels-fyi/pay?${query}`, { signal: controller.signal })
      .then(res => (res.ok ? res.json() : { status: "error", reason: `HTTP ${res.status}` }))
      .then((data: LevelsPay) => setPay(data))
      .catch(err => { if (err?.name !== "AbortError") setPay({ status: "error", reason: "Could not reach CareerOS API" }); });
    return () => controller.abort();
  }, [job.company, job.title, job.location]);

  if (!job.company || !job.title) return null;
  let value: string;
  let detail: string | undefined;
  if (!pay) value = "Looking up…";
  else if (pay.status !== "ok") { value = pay.status === "error" ? "Unavailable" : "No Levels.fyi data"; detail = pay.reason; }
  else {
    const range = usd(pay.p10) && usd(pay.p90) ? `${usd(pay.p10)}–${usd(pay.p90)}` : null;
    const where = [pay.levelName || pay.level || "all levels", pay.location].filter(Boolean).join(" · ");
    value = [usd(pay.median) ? `${usd(pay.median)} median` : null, range].filter(Boolean).join(" · ") || "No pay figures";
    detail = `Total yearly pay, ${where}`;
  }
  return (
    <div className={styles.levelsPay} title={detail}>
      <dt>Levels.fyi</dt>
      <dd>
        {pay?.url ? <a href={pay.url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>{value} ↗</a> : value}
        {detail ? <small>{detail}</small> : null}
      </dd>
    </div>
  );
}
