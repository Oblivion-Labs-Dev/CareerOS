"use client";

import { useState } from "react";

const LOGOS: Record<string, string> = {
  amazon: "/logos/amazon.jpeg",
  anthropic: "/logos/Anthropic.png",
  apple: "/logos/apple.png",
  clerk: "/logos/Clerk.dev.png",
  databricks: "/logos/Databricks.png",
  docusign: "/logos/docusign.png",
  doordash: "/logos/Doordash.jpeg",
  google: "/logos/google.png",
  lyft: "/logos/Lyft.png",
  meta: "/logos/meta.png",
  microsoft: "/logos/microsoft.png",
  netflix: "/logos/netflix.jpeg",
  oracle: "/logos/oracle.png",
  snowflake: "/logos/snowflake.jpeg",
  stripe: "/logos/stripe.png",
  twilio: "/logos/Twilio.png",
  udemy: "/logos/udemy-logo-share.png",
};

function getLogoUrl(name: string): string | null {
  const words = name.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/);
  for (const w of words) {
    if (LOGOS[w]) return LOGOS[w];
  }
  return null;
}

const PALETTES: [string, string][] = [
  ["#0d9488", "#0f766e"],
  ["#14b8a6", "#0284c7"],
  ["#6366f1", "#4f46e5"],
  ["#8b5cf6", "#7c3aed"],
  ["#06b6d4", "#0891b2"],
  ["#10b981", "#059669"],
  ["#f97316", "#ea580c"],
  ["#3b82f6", "#2563eb"],
];

export interface CompanyAvatarProps {
  name: string;
  size?: number;
  className?: string;
}

/**
 * Displays a company logo when available under `/logos/` or a deterministic
 * gradient-initials badge fallback.
 */
export function CompanyAvatar({ name, size = 32, className }: CompanyAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const logoUrl = getLogoUrl(name);
  const br = Math.round(size * 0.28);

  if (logoUrl && !imgFailed) {
    return (
      <img
        src={logoUrl}
        alt=""
        aria-hidden="true"
        className={className}
        onError={() => setImgFailed(true)}
        style={{
          width: size,
          height: size,
          borderRadius: br,
          objectFit: "contain",
          flexShrink: 0,
          background: "#ffffff",
          border: "1px solid rgba(15, 23, 42, 0.08)",
          padding: Math.max(2, Math.round(size * 0.09)),
          boxShadow: "0 1px 3px rgba(15, 23, 42, 0.08)",
        }}
      />
    );
  }

  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const hash = name.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const [from, to] = PALETTES[hash % PALETTES.length];

  return (
    <span
      aria-hidden="true"
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#ffffff",
        fontWeight: 700,
        flexShrink: 0,
        userSelect: "none",
        width: size,
        height: size,
        borderRadius: br,
        background: `linear-gradient(135deg, ${from}, ${to})`,
        fontSize: Math.max(10, Math.round(size * 0.34)),
        boxShadow: "0 2px 6px rgba(15, 23, 42, 0.14)",
      }}
    >
      {initials || "?"}
    </span>
  );
}
