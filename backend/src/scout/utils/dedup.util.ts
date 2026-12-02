import { createHash } from 'crypto';
import { JobBoardSource } from '../enums/scout.enums';

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gh_src',
  'ref',
  'source',
  'lever-source',
  'lever-origin',
  'ashby_source',
  'trk',
  'fbclid',
  'gclid',
]);

const PRESERVED_JOB_ID_PARAMS = new Set(['gh_jid', 'ashby_jid', 'job_id', 'jid']);

export function canonicalizeUrl(rawUrl: string): string {
  const input = (rawUrl ?? '').trim();
  if (!input) return '';
  try {
    const parsed = new URL(input);
    const kept = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      const kl = k.toLowerCase();
      if (TRACKING_QUERY_PARAMS.has(kl)) continue;
      if (PRESERVED_JOB_ID_PARAMS.has(kl)) {
        kept.set(kl, v);
      }
    }
    const qs = kept.toString();
    const cleanPath = parsed.pathname.replace(/\/+$/, '') || '/';
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${cleanPath}${qs ? `?${qs}` : ''}`;
  } catch {
    return input.split('?')[0]!.toLowerCase().replace(/\/+$/, '');
  }
}

export function normalizeCompanyName(company: string): string {
  return (company ?? '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|technologies|labs|ai|hq|io)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function stripLevelFromTitle(title: string): string {
  return (title ?? '')
    .toLowerCase()
    .replace(/\b(senior|sr\.?|staff|principal|lead|junior|jr\.?|entry|associate|i|ii|iii|iv|v|l[3-8]|ic[2-7]|e[3-7]|sde\s*[123])\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeLocationForDedup(location: string): string {
  return (location ?? '')
    .toLowerCase()
    .replace(/\b(united states|usa|us)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function computeJobFingerprint(input: {
  companyName: string;
  jobTitle: string;
  locationText: string;
  applyUrl: string;
}): string {
  const canonical = canonicalizeUrl(input.applyUrl);
  const raw = `${normalizeCompanyName(input.companyName)}|${(input.jobTitle ?? '').toLowerCase().trim()}|${canonical}`;
  return createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

export function computeFuzzySignature(input: {
  companyName: string;
  jobTitle: string;
  locationText: string;
  descriptionText: string;
}): string {
  const descPrefix = (input.descriptionText ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280);
  const raw = `${normalizeCompanyName(input.companyName)}|${stripLevelFromTitle(input.jobTitle)}|${normalizeLocationForDedup(input.locationText)}|${descPrefix}`;
  return createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

export function computeCrossSourceKey(input: { companyName: string; jobTitle: string }): string {
  const comp = normalizeCompanyName(input.companyName);
  const title = stripLevelFromTitle(input.jobTitle);
  return `${comp}::${title}`;
}

export function locationsCompatible(locA: string, locB: string): boolean {
  const a = normalizeLocationForDedup(locA);
  const b = normalizeLocationForDedup(locB);
  if (!a || !b) return true;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  if (/\bremote\b/.test(a) && /\bremote\b/.test(b)) return true;
  const firstA = a.split(' ')[0];
  const firstB = b.split(' ')[0];
  return Boolean(firstA && firstB && firstA.length >= 3 && firstA === firstB);
}

const SOURCE_QUALITY_RANK: Record<string, number> = {
  [JobBoardSource.Greenhouse]: 95,
  [JobBoardSource.Ashby]: 95,
  [JobBoardSource.Lever]: 95,
  [JobBoardSource.Workday]: 92,
  [JobBoardSource.SmartRecruiters]: 92,
  [JobBoardSource.Workable]: 90,
  [JobBoardSource.Recruitee]: 90,
  [JobBoardSource.Pinpoint]: 90,
  [JobBoardSource.Breezy]: 88,
  [JobBoardSource.Icims]: 85,
  [JobBoardSource.Jobvite]: 85,
  [JobBoardSource.JazzHR]: 85,
  [JobBoardSource.Indeed]: 55,
};

export function getSourceQualityRank(source: string): number {
  return SOURCE_QUALITY_RANK[source] ?? 50;
}
