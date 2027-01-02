// Titles above target seniority range — user is MS 2025, targeting entry/mid IC roles only
const TOO_HIGH: string[] = [
  // Explicit user constraint: "don't apply to senior roles"
  'senior', 'sr.', ' sr ', ', sr', '- sr',
  // Staff-level IC (above senior — Anthropic uses "Staff+" notation)
  ' staff ', 'staff+', ', staff', '- staff',
  // Management, PM/TPM, and above
  'director', ' vp ', 'vp,', 'vp of', 'v.p.', 'vice president',
  'head of', 'principal', 'principal engineer', 'senior staff',
  'engineering manager', 'engineering lead', 'technical lead', 'tech lead',
  'technical project manager', 'technical program manager', 'product manager',
  'project manager', 'program manager',
  ' manager ', 'manager,', '/ manager', '- manager',
  'founding engineer', 'member of technical staff',
  'chief ', 'cto', 'ceo', 'cfo', 'coo', 'president', 'advisor', 'distinguished',
  'lead engineer', 'lead software',
  ' sde iii', ' sde 3', 'engineer iii', 'engineer 3', 'level 3', ' l5 ', ' l6 ',
];

// Only hard-filter internships — not full-time roles.
// New grad / entry-level / associate are intentionally kept: Sumeet (MS 2025) is eligible.
const NOT_FULL_TIME: string[] = [
  'intern', 'internship', 'co-op', 'coop',
];

export interface SeniorityCheckResult {
  passes: boolean;
  reason: string | null;
}

const SENIORITY_EXCLUDE_RE =
  /\b(senior|sr\.?|staff|principal|distinguished|fellow|director|vp|vice president|head of|engineering manager|engineering lead|tech lead|technical lead|lead engineer|lead software|founding|member of technical staff|chief|cto|ceo|cfo|coo|president|advisor|sde\s*(?:iii|3)|engineer\s*(?:iii|iv|3|4)|l[5-9]|ic[4-9]|e[5-9])\b/i;

export function checkSeniority(jobTitle: string): SeniorityCheckResult {
  const folded = jobTitle.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const t = ` ${folded.toLowerCase()} `;

  if (SENIORITY_EXCLUDE_RE.test(folded)) {
    return { passes: false, reason: `seniority too high — "${jobTitle}"` };
  }

  for (const kw of TOO_HIGH) {
    if (t.includes(kw)) {
      return { passes: false, reason: `seniority too high — "${kw.trim()}" in title` };
    }
  }

  for (const kw of NOT_FULL_TIME) {
    if (t.includes(kw)) {
      return { passes: false, reason: `not a full-time role — "${kw.trim()}" in title` };
    }
  }

  return { passes: true, reason: null };
}

export function scoreSeniority(jobTitle: string, targetTitles: string[]): number {
  const t = jobTitle.toLowerCase();
  const targetHasSenior = targetTitles.some((tt) => tt.toLowerCase().includes('senior'));

  if (t.includes('senior') || t.includes('sr.') || /\bsr\b/.test(t)) {
    return targetHasSenior ? 20 : 12;
  }

  // Roman numeral / numeric level e.g. "Engineer II", "Engineer III"
  if (/\b(ii|iii|iv|2|3)\b/.test(t)) return 15;

  // New grad / entry-level — lower seniority score but not excluded
  if (/new grad|entry.level|entry level|associate engineer/i.test(t)) return 10;

  // No seniority modifier — generic level
  return 15;
}
