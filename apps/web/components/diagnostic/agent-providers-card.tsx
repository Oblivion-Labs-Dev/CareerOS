"use client";

import { useEffect, useState } from "react";
import styles from "./diagnostic.module.css";
import { fetchAgentProviders, type AgentProviderStatus } from "@/lib/diagnostic-api";

type ProviderPill = {
  label: string;
  active: boolean;
  detail: string;
};

export function AgentProvidersCard({ initial }: { initial?: AgentProviderStatus | null }) {
  const [data, setData] = useState<AgentProviderStatus | null>(initial ?? null);
  const [loading, setLoading] = useState(!initial);

  useEffect(() => {
    if (initial) {
      setData(initial);
      setLoading(false);
      return;
    }
    let cancelled = false;
    void fetchAgentProviders()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initial]);

  const pills: ProviderPill[] = data
    ? [
        {
          label: `Ollama (${data.ollamaModel})`,
          active: data.ollama,
          detail: data.ollama ? "Ready" : "Offline",
        },
        { label: "claude CLI", active: data.claudeCli, detail: data.claudeCli ? "Detected" : "Not found" },
        { label: "agy CLI", active: data.agyCli, detail: data.agyCli ? "Detected" : "Not found" },
        { label: "codex CLI", active: data.codexCli, detail: data.codexCli ? "Detected" : "Not found" },
        { label: "Gemini API", active: data.gemini, detail: data.gemini ? "Key set" : "Unset" },
        { label: "Anthropic API", active: data.anthropic, detail: data.anthropic ? "Key set" : "Unset" },
        { label: "OpenAI API", active: data.openai, detail: data.openai ? "Key set" : "Unset" },
        { label: "OpenRouter API", active: data.openrouter, detail: data.openrouter ? "Key set" : "Unset" },
      ]
    : [];

  return (
    <section className={styles.sectionCard} aria-label="Local Models and Agent CLI Detection">
      <div className={styles.cardHeader}>
        <div className={styles.headerLeft}>
          <h2 className={styles.cardTitle}>Local Models &amp; Agent CLI Detection</h2>
          {data ? (
            <span className={styles.healthSummaryBadge} data-status="healthy">
              preferred: {data.preferred}
            </span>
          ) : null}
        </div>
      </div>

      {loading ? (
        <p className="muted" style={{ margin: 0 }}>Checking local models and agent CLIs…</p>
      ) : !data ? (
        <p className="muted" style={{ margin: 0 }}>Could not inspect local models or agent CLIs.</p>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          {pills.map((pill) => (
            <span
              key={pill.label}
              className={styles.serviceBadge}
              data-status={pill.active ? "healthy" : "unknown"}
              style={{
                padding: "0.35rem 0.7rem",
                borderRadius: "999px",
                fontSize: "0.75rem",
                fontWeight: 600,
                border: "1px solid var(--matte-edge, var(--border))",
                background: pill.active
                  ? "color-mix(in srgb, var(--accent, #14b8a6) 14%, transparent)"
                  : "var(--clay-well-bg, var(--control-bg))",
              }}
            >
              <span className={styles.serviceStatusDot} />
              {pill.label}: {pill.detail}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
