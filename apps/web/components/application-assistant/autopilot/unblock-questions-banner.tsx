"use client";

import { useState } from "react";
import { answerQuestionGroup } from "@/lib/application-assistant-api";
import { useToast } from "@/components/ui/toast";
import type { QuestionGroupRow } from "./pending-question-answers";
import styles from "./unblock-questions-banner.module.css";

export function UnblockQuestionsBanner({
  groups,
  onAnswered,
}: {
  groups: QuestionGroupRow[];
  onAnswered?: () => void;
}) {
  const toast = useToast();
  const [expanded, setExpanded] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyQuestion, setBusyQuestion] = useState<string | null>(null);

  if (!groups || groups.length === 0) return null;

  const totalBlockedJobs = new Set(groups.flatMap((g) => g.jobIds)).size;
  const visibleGroups = expanded ? groups : groups.slice(0, 2);

  const handleSave = async (group: QuestionGroupRow) => {
    const value = (drafts[group.question] ?? "").trim();
    if (!value) return;
    setBusyQuestion(group.question);
    try {
      const res = await answerQuestionGroup({
        question: group.question,
        answer: value,
        variants: group.variants,
        jobIds: group.jobIds,
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[group.question];
        return next;
      });
      toast({
        message: res.message || `Saved answer and updated ${group.jobIds.length} jobs`,
        variant: "success",
      });
      onAnswered?.();
    } catch (err) {
      toast({
        message: err instanceof Error ? err.message : "Could not save answer",
        variant: "error",
      });
    } finally {
      setBusyQuestion(null);
    }
  };

  return (
    <section className={styles.banner} aria-label="Unblock pending screening questions">
      <div className={styles.header}>
        <div className={styles.iconBox} aria-hidden="true">✦</div>
        <div className={styles.headerCopy}>
          <p className={styles.title}>
            Answer once, unblock {totalBlockedJobs} stalled application{totalBlockedJobs === 1 ? "" : "s"}
          </p>
          <p className={styles.sub}>
            {groups.length} recurring screening question{groups.length === 1 ? "" : "s"} waiting for an answer
          </p>
        </div>
        {groups.length > 2 ? (
          <button
            type="button"
            className={styles.toggleBtn}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? "Show fewer" : `Show all ${groups.length}`}
          </button>
        ) : null}
      </div>

      <div className={styles.list}>
        {visibleGroups.map((group) => (
          <div key={group.question} className={styles.item}>
            <div className={styles.itemLeft}>
              <p className={styles.question}>{group.question}</p>
              <p className={styles.meta}>
                Asked by <strong>{group.jobCount ?? group.jobIds.length}</strong> job
                {(group.jobCount ?? group.jobIds.length) === 1 ? "" : "s"}
                {typeof group.unblocksAlone === "number" && group.unblocksAlone > 0 ? (
                  <span className={styles.unblockAccent}>
                    {" "}
                    · unblocks {group.unblocksAlone} immediately
                  </span>
                ) : null}
              </p>
            </div>
            <div className={styles.formRow}>
              <input
                type="text"
                className={styles.input}
                aria-label={`Answer for ${group.question}`}
                placeholder="Enter grounded answer…"
                value={drafts[group.question] ?? ""}
                onChange={(e) =>
                  setDrafts((prev) => ({ ...prev, [group.question]: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleSave(group);
                }}
              />
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={busyQuestion === group.question || !(drafts[group.question] ?? "").trim()}
                onClick={() => void handleSave(group)}
              >
                {busyQuestion === group.question ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
