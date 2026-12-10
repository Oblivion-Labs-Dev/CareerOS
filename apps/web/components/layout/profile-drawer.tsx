"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { UserProfile } from "@career-os/core";
import { getClientApiBaseUrl } from "@/lib/api";
import { fetchCachedJson } from "@/lib/client-fetch-cache";
import styles from "./profile-drawer.module.css";

type DrawerProfile = Partial<UserProfile> & Record<string, unknown>;

export function ProfileDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [profile, setProfile] = useState<DrawerProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);

    setLoading(true);
    setError(null);
    void fetchCachedJson<{ profile: DrawerProfile | null }>(`${getClientApiBaseUrl()}/profile`)
      .then((res) => setProfile(res.profile ?? {}))
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load profile"))
      .finally(() => setLoading(false));

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  const fullName =
    (profile?.fullName || `${profile?.firstName ?? ""} ${profile?.lastName ?? ""}`.trim()) ||
    "Candidate Profile";
  const initials = fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase() || "C";
  const roleLine =
    [profile?.targetRole || profile?.currentTitle, profile?.currentCompany]
      .filter(Boolean)
      .join(" · ") || "Complete your target role & experience";
  const workExpCount = Array.isArray(profile?.workExperience) ? profile.workExperience.length : 0;
  const eduCount = Array.isArray(profile?.education) ? profile.education.length : 0;

  return createPortal(
    <>
      <div className={styles.backdrop} onClick={onClose} aria-hidden="true" />
      <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label="Candidate Profile Drawer">
        <div className={styles.header}>
          <span className={styles.headerTitle}>Candidate Profile</span>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close profile drawer">
            ✕
          </button>
        </div>

        <div className={styles.body}>
          {loading ? (
            <p className="muted">Loading profile…</p>
          ) : error ? (
            <p className="muted" role="alert">{error}</p>
          ) : (
            <>
              <div className={styles.heroCard}>
                <div className={styles.avatar}>{initials}</div>
                <div style={{ minWidth: 0 }}>
                  <h2 className={styles.name}>{fullName}</h2>
                  <p className={styles.role}>{roleLine}</p>
                </div>
              </div>

              <div className={styles.section}>
                <h3 className={styles.sectionLabel}>Contact &amp; Location</h3>
                <dl className={styles.grid}>
                  <div className={styles.field}>
                    <dt>Email</dt>
                    <dd>{profile?.email || "Not set"}</dd>
                  </div>
                  <div className={styles.field}>
                    <dt>Phone</dt>
                    <dd>{profile?.phone || "Not set"}</dd>
                  </div>
                  <div className={styles.field}>
                    <dt>Location</dt>
                    <dd>{profile?.location || "Not set"}</dd>
                  </div>
                  <div className={styles.field}>
                    <dt>Salary Target</dt>
                    <dd>{profile?.salaryExpectations || "Not set"}</dd>
                  </div>
                </dl>
              </div>

              <div className={styles.section}>
                <h3 className={styles.sectionLabel}>Autopilot Readiness</h3>
                <div className={styles.pills}>
                  <span className={styles.pill}>
                    Work Auth: {profile?.workAuthorization || "Unset"}
                  </span>
                  <span className={styles.pill}>
                    Sponsorship: {profile?.sponsorship || "Unset"}
                  </span>
                  <span className={styles.pill}>
                    {workExpCount} work role{workExpCount === 1 ? "" : "s"}
                  </span>
                  <span className={styles.pill}>
                    {eduCount} degree{eduCount === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
            </>
          )}

          <div className={styles.actions}>
            <Link href="/profile" className="btn-primary btn-sm" onClick={onClose}>
              Open Full Profile →
            </Link>
            <Link href="/profile?onboard=1" className="btn-secondary btn-sm" onClick={onClose}>
              Launch Setup Wizard
            </Link>
          </div>
        </div>
      </aside>
    </>,
    document.body,
  );
}
