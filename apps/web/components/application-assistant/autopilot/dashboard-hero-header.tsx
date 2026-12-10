"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "./dashboard-hero-header.module.css";

export function DashboardHeroHeader({
  firstName,
  reviewCount,
}: {
  firstName?: string | null;
  reviewCount?: number;
}) {
  const [greeting, setGreeting] = useState("Welcome back");

  useEffect(() => {
    const h = new Date().getHours();
    setGreeting(h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");
  }, []);

  return (
    <div className={styles.header}>
      <div>
        <h2 className={styles.title}>
          {greeting}
          {firstName ? (
            <>
              , <span className="gradient-text">{firstName}</span>
            </>
          ) : null}
        </h2>
        <p className={styles.subtitle}>
          Your 2.5D job search studio — autopilot, match pipeline, and live status in one place.
        </p>
      </div>

      <div className={styles.actions}>
        <Link href="/applications?tab=review" className="btn-secondary btn-sm">
          Review Center{typeof reviewCount === "number" && reviewCount > 0 ? ` (${reviewCount})` : ""}
        </Link>
        <Link href="/profile" className="btn-primary btn-sm">
          Edit Profile
        </Link>
      </div>
    </div>
  );
}
