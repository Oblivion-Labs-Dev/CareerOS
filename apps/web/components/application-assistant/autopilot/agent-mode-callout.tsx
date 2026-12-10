"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "careeros-agent-tip-dismissed";

export function AgentModeCallout() {
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      setDismissed(false);
    }
  }, []);

  if (dismissed) return null;

  return (
    <div
      role="region"
      aria-label="Agent Mode Ready"
      style={{
        marginBottom: "1rem",
        padding: "0.75rem 1rem",
        borderRadius: "18px",
        border: "1px solid color-mix(in srgb, var(--accent, #14b8a6) 28%, transparent)",
        background: "color-mix(in srgb, var(--accent, #14b8a6) 10%, var(--card, transparent))",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "0.75rem",
        fontSize: "0.8125rem",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", minWidth: 0 }}>
        <span
          aria-hidden="true"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: "1.65rem",
            height: "1.65rem",
            borderRadius: "10px",
            background: "color-mix(in srgb, var(--accent, #14b8a6) 18%, transparent)",
            color: "var(--accent, #14b8a6)",
            flexShrink: 0,
            fontWeight: 700,
          }}
        >
          ✦
        </span>
        <p style={{ margin: 0, lineHeight: 1.45 }}>
          <strong>Agent Mode Ready:</strong> Run CareerOS with Claude Code, Antigravity (AGY), Codex, or local Ollama so your agent can answer pending screening questions and diagnose form issues via{" "}
          <code style={{ fontFamily: "var(--font-figure, monospace)" }}>AGENTS.md</code> and{" "}
          <code style={{ fontFamily: "var(--font-figure, monospace)" }}>.agent/workflows/</code>.
        </p>
      </div>
      <button
        type="button"
        className="btn-ghost btn-sm"
        aria-label="Dismiss agent mode tip"
        title="Dismiss tip"
        onClick={() => {
          setDismissed(true);
          try {
            localStorage.setItem(STORAGE_KEY, "1");
          } catch {
            // noop
          }
        }}
        style={{ flexShrink: 0 }}
      >
        ✕
      </button>
    </div>
  );
}
