"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CareerIcon } from "@/components/ui/career-icon";
import { WorkspaceLoading } from "@/components/ui/workspace-loading";
import { getClientApiBaseUrl } from "@/lib/api";
import styles from "./japan-playbook.module.css";
import type { CompanyTierEntry, JapanPlaybookData } from "./types";

type TabId = "overview" | "companies" | "visa" | "callbacks" | "traps";

const TABS: { id: TabId; label: string }[] = [
  { id: "overview", label: "Overview & Fit" },
  { id: "companies", label: "Top-1% Companies" },
  { id: "visa", label: "Visa & HSP Calculator" },
  { id: "callbacks", label: "Get Calls Playbook" },
  { id: "traps", label: "Offer & Tax Traps" },
];

function salaryPointsForJpy(salaryMillion: number, ageBracket: string): number {
  if (salaryMillion >= 10) return 40;
  if (salaryMillion >= 9) return 35;
  if (salaryMillion >= 8) return 30;
  if (salaryMillion >= 7) return ageBracket === "40plus" ? 20 : 25;
  if (salaryMillion >= 6) return ageBracket === "under30" || ageBracket === "30to34" ? 20 : 15;
  if (salaryMillion >= 5) return ageBracket === "under30" ? 15 : 10;
  if (salaryMillion >= 4 && ageBracket === "under30") return 10;
  return 0;
}

export function JapanPlaybookView() {
  const [data, setData] = useState<JapanPlaybookData | null>(null);
  const [error, setError] = useState<string>("");
  const [tab, setTab] = useState<TabId>("overview");
  const [tierFilter, setTierFilter] = useState<0 | 1 | 2 | 3>(0);
  const [companyQuery, setCompanyQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string>("");

  // Interactive HSP calculator state (pre-seeded from profileFit when loaded)
  const [eduId, setEduId] = useState("masters");
  const [expId, setExpId] = useState("7to9");
  const [ageId, setAgeId] = useState("30to34");
  const [salaryMillion, setSalaryMillion] = useState(20);
  const [selectedBonuses, setSelectedBonuses] = useState<string[]>(["top_uni"]);

  // Minashi Zangyo effective hourly rate calculator
  const [offerBaseMillion, setOfferBaseMillion] = useState(18);
  const [minashiHours, setMinashiHours] = useState(30);

  useEffect(() => {
    let cancelled = false;
    fetch(`${getClientApiBaseUrl()}/japan/playbook`, {
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`API returned ${res.status}`);
        }
        return (await res.json()) as JapanPlaybookData;
      })
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        if (payload.profileFit?.highestDegreeId) {
          setEduId(payload.profileFit.highestDegreeId);
        }
        if (payload.profileFit?.experienceBracketId) {
          setExpId(payload.profileFit.experienceBracketId);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load Japan Playbook");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? "" : cur)), 1800);
    } catch {
      /* clipboard blocked */
    }
  };

  const hspCalc = useMemo(() => {
    if (!data) {
      return { total: 0, jSkip: false, prLabel: "—" };
    }
    const eduPts = data.hspPointsTable.education.find((x) => x.id === eduId)?.points ?? 0;
    const expPts = data.hspPointsTable.experience.find((x) => x.id === expId)?.points ?? 0;
    const agePts = data.hspPointsTable.age.find((x) => x.id === ageId)?.points ?? 0;
    const salPts = salaryPointsForJpy(salaryMillion, ageId);
    const bonusPts = selectedBonuses.reduce((sum, id) => {
      const b = data.hspPointsTable.bonuses.find((x) => x.id === id);
      return sum + (b?.points ?? 0);
    }, 0);
    const total = eduPts + expPts + agePts + salPts + bonusPts;
    const jSkip = salaryMillion >= 20 && (eduId === "phd" || eduId === "masters" || expId === "10plus");
    const prLabel = jSkip
      ? "J-Skip Qualified -> 1-Year PR (Bypasses Points)"
      : total >= 80
        ? "HSP 80+ Points -> 1-Year PR Fast-Track"
        : total >= 70
          ? "HSP 70+ Points -> 3-Year PR Track"
          : "Below 70 pts -> Standard Engineer Visa (Wait for raise/bonus)";
    return { total, jSkip, prLabel };
  }, [data, eduId, expId, ageId, salaryMillion, selectedBonuses]);

  const companyLiveCountMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!data) return map;
    for (const entry of data.companyTiers) {
      let total = 0;
      for (const row of data.livePipeline.companyCounts) {
        const low = row.company.toLowerCase();
        if (entry.matchAliases.some((alias) => low.includes(alias))) {
          total += row.count;
        }
      }
      map.set(entry.id, total);
    }
    return map;
  }, [data]);

  const filteredCompanies = useMemo(() => {
    if (!data) return [];
    const q = companyQuery.trim().toLowerCase();
    return data.companyTiers.filter((c: CompanyTierEntry) => {
      if (tierFilter !== 0 && c.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q) ||
        c.compDrivers.toLowerCase().includes(q)
      );
    });
  }, [data, tierFilter, companyQuery]);

  if (error) {
    return (
      <div className={styles.page}>
        <div className={styles.errorBox}>
          Could not load Japan Playbook from backend ({error}). Ensure the CareerOS API server is running on port 4000.
        </div>
      </div>
    );
  }

  if (!data) {
    return <WorkspaceLoading label="Loading Japan Top-1% Playbook…" shape="grid" rows={6} />;
  }

  const { marketBenchmarks, profileFit, livePipeline, visaPathways, callbackPlaybook, offerTraps, sources } = data;
  const maxLadder = Math.max(...marketBenchmarks.incomeLadder.map((x) => x.numericMillion), 35);
  const monthlyHours = 160 + minashiHours;
  const effectiveHourlyJpy = Math.round((offerBaseMillion * 1_000_000) / (12 * monthlyHours));
  const standardHourlyJpy = Math.round((offerBaseMillion * 1_000_000) / (12 * 160));

  return (
    <div className={styles.page}>
      <section className={styles.header}>
        <div className={styles.headerCopy}>
          <div className={styles.eyebrow}>Japan Market Intelligence · Top 1% Strategy</div>
          <h1 className={styles.title}>Japan Top-1% SWE Playbook</h1>
          <p className={styles.subtitle}>
            Data-backed targets for ¥18M–¥55M+ Tokyo packages, J-Skip / HSP 1-year Permanent Residency, callback optimization, and real queued openings.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/applications" className={styles.actionBtnPrimary}>
            <CareerIcon name="applypilot" size={15} />
            Open Autopilot ({livePipeline.submittableQueued} Submittable)
          </Link>
          <Link href="/profile" className={styles.actionBtn}>
            <CareerIcon name="profile" size={15} />
            Profile
          </Link>
        </div>
      </section>

      <section className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Japan Top 1% Income</span>
          <span className={styles.kpiValue}>{marketBenchmarks.ntaTop1PercentJpy}</span>
          <span className={styles.kpiHint}>vs. {marketBenchmarks.ntaNationalMedianJpy} national median</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>J-Skip Fast-Track</span>
          <span className={styles.kpiValue}>{profileFit.jSkipEligibleAt20m ? "Qualified @ ¥20M" : "Needs MS or 10yr"}</span>
          <span className={styles.kpiHint}>
            {profileFit.highestDegreeLabel} · {profileFit.yearsExperience} yrs &rarr; 1-Yr PR
          </span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Live Submittable Queue</span>
          <span className={styles.kpiValue}>{livePipeline.submittableQueued}</span>
          <span className={styles.kpiHint}>
            of {livePipeline.queued} queued Japan roles · Floor {livePipeline.minMatchScore}%
          </span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Tier 1 & Tier 2 Queued</span>
          <span className={styles.kpiValue}>
            {livePipeline.tier1Queued} / {livePipeline.tier2Queued}
          </span>
          <span className={styles.kpiHint}>Tier-1 (¥20M+) / Tier-2 scaleup submittable</span>
        </div>
      </section>

      <nav className={styles.tabs} role="tablist" aria-label="Japan Playbook sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={styles.tabBtn}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
        <>
          <div className={styles.gridTwo}>
            <article className={styles.card}>
              <div className={styles.cardTitle}>
                <span>Your Profile Fit for Japan Top-1%</span>
                <span className={profileFit.jSkipEligibleAt20m ? styles.badgeSuccess : styles.badgeAccent}>
                  {profileFit.jSkipEligibleAt20m ? "J-Skip Eligible" : "HSP Track"}
                </span>
              </div>
              <p className={styles.mutedText}>
                Grounded in your live CareerOS profile ({profileFit.currentTitle}, {profileFit.yearsExperience} yrs, {profileFit.highestDegreeLabel}
                {profileFit.notableCompanies.length ? `, ex-${profileFit.notableCompanies.slice(0, 2).join(" & ")}` : ""}):
              </p>
              <ul className={styles.list}>
                <li>
                  <strong>Education + Experience Base:</strong> {profileFit.educationPoints} pts ({profileFit.highestDegreeLabel}) +{" "}
                  {profileFit.experiencePoints} pts ({profileFit.yearsExperience} yrs) ={" "}
                  <strong>{profileFit.baseHspPointsWithoutAgeOrSalary} base HSP points</strong> before Age, Salary, or Bonus points.
                </li>
                <li>
                  <strong>J-Skip Eligibility:</strong>{" "}
                  {profileFit.jSkipEligibleAt20m
                    ? "Met! Master's/PhD (or 10+ yrs) clears J-Skip immediately on any ¥20M+ (~$133K+) Japan offer -> 1-Year PR."
                    : "Not yet met for J-Skip unless you hold a Master's/PhD or 10+ yrs exp — target 80+ HSP points instead."}
                </li>
                <li>
                  <strong>Target Role Velocity:</strong> {marketBenchmarks.englishFirstVisaSponsorshipRate}. Highest overseas callback rates are for distributed backend, cloud/infra, and AI/FDE engineers.
                </li>
              </ul>
            </article>

            <article className={styles.card}>
              <div className={styles.cardTitle}>
                <span>Japan Income Distribution vs. Tokyo SWE</span>
                <span className={styles.badgeNeutral}>NTA + Levels.fyi</span>
              </div>
              <div className={styles.ladderList}>
                {marketBenchmarks.incomeLadder.map((step) => {
                  const pct = Math.min(100, Math.round((step.numericMillion / maxLadder) * 100));
                  const fillClass =
                    step.tone === "success"
                      ? `${styles.ladderFill} ${styles.ladderFillSuccess}`
                      : step.tone === "muted"
                        ? `${styles.ladderFill} ${styles.ladderFillMuted}`
                        : styles.ladderFill;
                  return (
                    <div key={step.label} className={styles.ladderRow}>
                      <div className={styles.ladderMeta}>
                        <span className={styles.ladderLabel}>{step.label}</span>
                        <span className={styles.ladderFig}>
                          {step.jpy} · {step.percentile}
                        </span>
                      </div>
                      <div className={styles.ladderTrack}>
                        <div className={fillClass} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          </div>

          <article className={styles.card}>
            <div className={styles.cardTitle}>
              <span>Top Live Submittable Japan Queue ({livePipeline.submittableQueued} ready)</span>
              <span className={styles.badgeAccent}>Min Match Floor: {livePipeline.minMatchScore}%</span>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Role</th>
                    <th>Location</th>
                    <th>Tier</th>
                    <th>Match</th>
                    <th>Apply Link</th>
                  </tr>
                </thead>
                <tbody>
                  {livePipeline.topQueuedJobs.slice(0, 20).map((job) => (
                    <tr key={job.id}>
                      <td><strong>{job.company}</strong></td>
                      <td>{job.title}</td>
                      <td>{job.location}</td>
                      <td>
                        {job.tier === 1 ? (
                          <span className={styles.badgeSuccess}>Tier 1</span>
                        ) : job.tier === 2 ? (
                          <span className={styles.badgeAccent}>Tier 2</span>
                        ) : (
                          <span className={styles.badgeNeutral}>Japan ATS</span>
                        )}
                      </td>
                      <td>{job.matchScore}%</td>
                      <td>
                        {job.applicationUrl ? (
                          <a href={job.applicationUrl} target="_blank" rel="noreferrer" className={styles.jobLink}>
                            ATS Posting
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                  {!livePipeline.topQueuedJobs.length && (
                    <tr>
                      <td colSpan={6} className={styles.mutedText}>
                        No submittable Japan jobs currently in QUEUED state.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </>
      )}

      {tab === "companies" && (
        <article className={styles.card}>
          <div className={styles.filterBar}>
            <input
              type="search"
              value={companyQuery}
              onChange={(e) => setCompanyQuery(e.target.value)}
              placeholder="Search companies, stacks, or notes…"
              className={styles.searchInput}
              aria-label="Filter Japan target companies"
            />
            <div className={styles.pillRow}>
              {([0, 1, 2, 3] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={styles.tabBtn}
                  aria-selected={tierFilter === t}
                  onClick={() => setTierFilter(t)}
                >
                  {t === 0 ? "All Tiers" : `Tier ${t}`}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.companyGrid}>
            {filteredCompanies.map((c) => {
              const liveOpenings = companyLiveCountMap.get(c.id) ?? 0;
              return (
                <section key={c.id} className={styles.card}>
                  <div className={styles.companyHeader}>
                    <div>
                      <strong>{c.name}</strong>
                      <div className={styles.mutedText}>{c.tierLabel}</div>
                    </div>
                    <span
                      className={
                        c.tier === 1
                          ? styles.badgeSuccess
                          : c.tier === 2
                            ? styles.badgeAccent
                            : styles.badgeDanger
                      }
                    >
                      Tier {c.tier}
                    </span>
                  </div>
                  <div className={styles.tcFigure}>
                    {c.tcRangeJpy} <span className={styles.mutedText}>({c.tcRangeUsdApprox})</span>
                  </div>
                  <div className={styles.pillRow}>
                    <span className={c.englishOnly ? styles.badgeSuccess : styles.badgeWarning}>
                      {c.englishOnly ? "English-First" : "Japanese Required"}
                    </span>
                    <span className={c.visaSponsorship ? styles.badgeAccent : styles.badgeNeutral}>
                      {c.visaSponsorship ? "Visa Sponsorship" : "Local Prefer"}
                    </span>
                    {liveOpenings > 0 && (
                      <span className={styles.badgeSuccess}>{liveOpenings} Queued Now</span>
                    )}
                  </div>
                  <div className={styles.mutedText}>
                    <strong>Drivers:</strong> {c.compDrivers}
                  </div>
                  <div className={styles.mutedText}>{c.notes}</div>
                </section>
              );
            })}
          </div>
        </article>
      )}

      {tab === "visa" && (
        <>
          <article className={styles.card}>
            <div className={styles.cardTitle}>
              <span>Interactive HSP Points & J-Skip Calculator</span>
              <span className={hspCalc.jSkip || hspCalc.total >= 80 ? styles.badgeSuccess : styles.badgeAccent}>
                {hspCalc.prLabel}
              </span>
            </div>

            <div className={styles.calcGrid}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Highest Degree</span>
                <select className={styles.selectInput} value={eduId} onChange={(e) => setEduId(e.target.value)}>
                  {data.hspPointsTable.education.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label} ({o.points} pts)
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>SWE Experience</span>
                <select className={styles.selectInput} value={expId} onChange={(e) => setExpId(e.target.value)}>
                  {data.hspPointsTable.experience.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label} ({o.points} pts)
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.field}>
                <span className={styles.fieldLabel}>Age Bracket</span>
                <select className={styles.selectInput} value={ageId} onChange={(e) => setAgeId(e.target.value)}>
                  {data.hspPointsTable.age.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label} ({o.points} pts)
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                Offered Annual Salary in Japan: <strong>¥{salaryMillion}M JPY</strong> (~${Math.round((salaryMillion * 1_000_000) / 150 / 1000)}K USD) · Salary Points: {salaryPointsForJpy(salaryMillion, ageId)} pts
              </span>
              <input
                type="range"
                min={6}
                max={35}
                step={1}
                value={salaryMillion}
                onChange={(e) => setSalaryMillion(Number(e.target.value))}
              />
            </label>

            <div className={styles.checkboxRow}>
              {data.hspPointsTable.bonuses.map((b) => {
                const checked = selectedBonuses.includes(b.id);
                return (
                  <label key={b.id} className={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedBonuses((cur) =>
                          checked ? cur.filter((x) => x !== b.id) : [...cur, b.id],
                        )
                      }
                    />
                    {b.label} (+{b.points})
                  </label>
                );
              })}
            </div>

            <div className={styles.calcResult}>
              <div>
                <div className={styles.kpiLabel}>Estimated HSP Score</div>
                <div className={styles.calcScore}>{hspCalc.total} pts</div>
              </div>
              <div className={styles.mutedText}>
                {hspCalc.jSkip
                  ? "J-Skip clears 1-Year PR directly via ¥20M+ income without needing points."
                  : "70+ pts grants 5-Yr HSP visa (3-Yr PR); 80+ pts grants 1-Yr PR."}
              </div>
            </div>
          </article>

          <div className={styles.gridTwo}>
            {visaPathways.map((v) => (
              <article key={v.id} className={styles.card}>
                <div className={styles.cardTitle}>
                  <span>{v.name}</span>
                  <span className={v.id === "j-skip" ? styles.badgeSuccess : styles.badgeAccent}>{v.badge}</span>
                </div>
                <div className={styles.mutedText}>
                  <strong>PR Timeline:</strong> {v.prTimeline}
                </div>
                <ul className={styles.list}>
                  {v.requirements.map((req) => (
                    <li key={req}>{req}</li>
                  ))}
                </ul>
                <div className={styles.mutedText}>
                  <strong>Key Benefits:</strong> {v.perks.join(" · ")}
                </div>
                <div className={styles.mutedText}>
                  <strong>Watch out:</strong> {v.caveat}
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {tab === "callbacks" && (
        <div className={styles.gridTwo}>
          <article className={styles.card}>
            <div className={styles.cardTitle}>
              <span>Resume Rules for Maximum Callbacks</span>
              <span className={styles.badgeSuccess}>ATS + Recruiter</span>
            </div>
            <ul className={styles.list}>
              {callbackPlaybook.resumeRules.map((r) => (
                <li key={r.title}>
                  <strong>{r.title}:</strong> {r.detail}
                </li>
              ))}
            </ul>
            <div className={styles.fieldLabel}>Recommended Line 2 Resume Header (Personalized)</div>
            <div className={styles.copyBox}>{profileFit.suggestedResumeHeader}</div>
            <button
              type="button"
              className={styles.copyBtn}
              onClick={() => handleCopy("header", profileFit.suggestedResumeHeader)}
            >
              {copiedId === "header" ? "Copied!" : "Copy Resume Header"}
            </button>
          </article>

          <article className={styles.card}>
            <div className={styles.cardTitle}>
              <span>Outreach Channels & Recruiter Script</span>
              <span className={styles.badgeAccent}>Bypass Ghosting</span>
            </div>
            <ul className={styles.list}>
              {callbackPlaybook.outreachChannels.map((c) => (
                <li key={c.channel}>
                  <strong>{c.channel}:</strong> {c.action} ({c.why})
                </li>
              ))}
            </ul>
            <div className={styles.fieldLabel}>Tokyo Recruiter Cold-Message Template</div>
            <div className={styles.copyBox}>{callbackPlaybook.outreachTemplate}</div>
            <button
              type="button"
              className={styles.copyBtn}
              onClick={() => handleCopy("outreach", callbackPlaybook.outreachTemplate)}
            >
              {copiedId === "outreach" ? "Copied!" : "Copy Outreach Message"}
            </button>
          </article>

          <article className={styles.card}>
            <div className={styles.cardTitle}>
              <span>Interview & "Why Japan?" Narrative</span>
            </div>
            <ul className={styles.list}>
              {callbackPlaybook.interviewTips.map((tip) => (
                <li key={tip.title}>
                  <strong>{tip.title}:</strong> {tip.detail}
                </li>
              ))}
            </ul>
          </article>
        </div>
      )}

      {tab === "traps" && (
        <>
          <article className={styles.card}>
            <div className={styles.cardTitle}>
              <span>Minashi Zangyo (Deemed Overtime) Effective Rate Check</span>
              <span className={minashiHours > 45 ? styles.badgeDanger : styles.badgeWarning}>
                {minashiHours > 45 ? "Red Flag (>45 hrs/mo)" : `${minashiHours} hrs/mo bundled`}
              </span>
            </div>
            <div className={styles.gridTwo}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Annual Base Offer: ¥{offerBaseMillion}M JPY</span>
                <input
                  type="range"
                  min={8}
                  max={35}
                  step={1}
                  value={offerBaseMillion}
                  onChange={(e) => setOfferBaseMillion(Number(e.target.value))}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Included Minashi Zangyo: {minashiHours} hrs / month</span>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={minashiHours}
                  onChange={(e) => setMinashiHours(Number(e.target.value))}
                />
              </label>
            </div>
            <div className={styles.calcResult}>
              <div>
                <div className={styles.kpiLabel}>Effective Hourly Base</div>
                <div className={styles.calcScore}>¥{effectiveHourlyJpy.toLocaleString()} / hr</div>
              </div>
              <div className={styles.mutedText}>
                vs. ¥{standardHourlyJpy.toLocaleString()} / hr without overtime ({monthlyHours} hrs/mo assumed). Any overtime past {minashiHours} hrs must be paid extra by law.
              </div>
            </div>
          </article>

          <div className={styles.gridTwo}>
            {offerTraps.map((trap) => (
              <article key={trap.id} className={styles.card}>
                <div className={styles.cardTitle}>
                  <span>{trap.title}</span>
                  <span
                    className={
                      trap.severity === "danger"
                        ? styles.badgeDanger
                        : trap.severity === "warning"
                          ? styles.badgeWarning
                          : styles.badgeAccent
                    }
                  >
                    {trap.severity === "danger" ? "High Impact Tax" : "Contract Check"}
                  </span>
                </div>
                <p className={styles.mutedText}>{trap.summary}</p>
                <p className={styles.mutedText}>
                  <strong>What to verify:</strong> {trap.whatToCheck}
                </p>
              </article>
            ))}
          </div>
        </>
      )}

      <footer className={styles.sourceFooter}>
        <span className={styles.kpiLabel}>Research Sources & Methodology</span>
        <div className={styles.mutedText}>{marketBenchmarks.currencyNote}</div>
        <ul className={styles.list}>
          {sources.map((s) => (
            <li key={s.title}>
              <strong>{s.title}:</strong> {s.scope}
            </li>
          ))}
        </ul>
      </footer>
    </div>
  );
}
