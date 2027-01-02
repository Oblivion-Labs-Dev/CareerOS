import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';

interface SimplifyListing {
  id: string;
  company_name?: string;
  title?: string;
  url?: string;
  locations?: string[];
  category?: string | null;
  active?: boolean;
  is_visible?: boolean;
  date_posted?: number | null;
  date_updated?: number | null;
}

const SIMPLIFY_FEEDS: Record<string, { url: string; format: 'json' | 'markdown' }> = {
  'new-grad': {
    url: 'https://raw.githubusercontent.com/SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json',
    format: 'json',
  },
  'speedyapply-newgrad': {
    url: 'https://raw.githubusercontent.com/speedyapply/2026-SWE-College-Jobs/main/NEW_GRAD_USA.md',
    format: 'markdown',
  },
  'jobright-newgrad': {
    url: 'https://raw.githubusercontent.com/jobright-ai/2025-Software-Engineer-New-Grad/master/README.md',
    format: 'markdown',
  },
};

const DIRECT_ATS_HOSTS = [
  'greenhouse.io',
  'ashbyhq.com',
  'lever.co',
  'workable.com',
  'smartrecruiters.com',
  'ats.rippling.com',
  'bamboohr.com',
  'jobs.gem.com',
  'recruitee.com',
  'pinpointhq.com',
  'breezy.hr',
  'jobvite.com',
  'applytojob.com',
];

const NON_US_ONLY_RE =
  /\b(canada|uk|united kingdom|london|germany|berlin|munich|france|paris|india|bangalore|bengaluru|hyderabad|pune|singapore|australia|sydney|melbourne|japan|tokyo|ireland|dublin|netherlands|amsterdam|poland|spain|italy|brazil|mexico|israel|tel aviv|china|shanghai|beijing)\b/i;

const US_HINT_RE =
  /\b(united states|usa|u\.s\.|remote)\b|,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/i;

/**
 * SimplifyJobs US Tech curated JSON feed connector.
 * Filters for active, non-intern US/Remote roles hosted on direct-apply ATS domains.
 */
@Injectable()
export class SimplifyJobsConnector implements IJobBoardConnector {
  private readonly logger = new Logger(SimplifyJobsConnector.name);
  readonly sourceSystem = JobBoardSource.SimplifyJobs;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const feed = SIMPLIFY_FEEDS[boardSlug.trim().toLowerCase()] ?? SIMPLIFY_FEEDS['new-grad']!;
    let response: Response;
    try {
      response = await fetch(feed.url, {
        signal: AbortSignal.timeout(Math.max(SCOUT_CONFIG.httpTimeoutMs, 20_000)),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: feed.format === 'json' ? 'application/json' : 'text/plain' },
      });
    } catch (err) {
      this.logger.error(`SimplifyJobs fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`SimplifyJobs API ${response.status} for board '${boardSlug}'`);
    }

    if (feed.format === 'markdown') {
      const md = await response.text();
      return this.parseMarkdownFeed(md, boardSlug);
    }

    const data = (await response.json()) as SimplifyListing[];
    if (!Array.isArray(data)) return [];

    const results: NormalizedJobListing[] = [];
    for (const j of data) {
      if (!j?.id || !j?.title || !j?.url || !j?.company_name) continue;
      if (j.active !== true || j.is_visible !== true) continue;
      if (/\bintern(ship)?\b|\bco-?op\b/i.test(j.title)) continue;

      const cleanUrl = this.stripTrackingParams(j.url);
      const lowerUrl = cleanUrl.toLowerCase();
      if (lowerUrl.includes('myworkdayjobs.com') || lowerUrl.includes('myworkday.com') || lowerUrl.includes('icims.com')) {
        continue;
      }
      if (!DIRECT_ATS_HOSTS.some((h) => lowerUrl.includes(h))) continue;

      const locs = Array.isArray(j.locations) ? j.locations : [];
      if (locs.length > 0 && !this.isUsOrRemote(locs)) continue;

      results.push({
        sourceJobId: String(j.id),
        boardSlug,
        companyName: j.company_name,
        jobTitle: j.title,
        locationText: locs.join('; '),
        departmentName: j.category ?? null,
        descriptionText: `${j.title} at ${j.company_name} (${j.category || 'Software Engineering'})`,
        applyUrl: cleanUrl,
        postedAtUtc: j.date_posted ? new Date(j.date_posted * 1000) : null,
        updatedAtUtc: j.date_updated ? new Date(j.date_updated * 1000) : null,
        compensationText: null,
      });
    }

    return results;
  }

  private parseMarkdownFeed(md: string, boardSlug: string): NormalizedJobListing[] {
    const results: NormalizedJobListing[] = [];
    const seenUrls = new Set<string>();
    const stripTags = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*+/g, '').trim();

    for (const line of md.split(/\r?\n/)) {
      if (!line.startsWith('|')) continue;
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      if (cells.length < 4) continue;
      if (cells[0].startsWith('---') || /^company$/i.test(stripTags(cells[0]))) continue;
      if (line.includes('🔒')) continue; // closed listing

      const companyName = stripTags(cells[0]);
      const jobTitle = stripTags(cells[1]);
      const locationText = stripTags(cells[2]);
      if (!companyName || !jobTitle || companyName === '↳') continue;
      if (/\bintern(ship)?\b|\bco-?op\b/i.test(jobTitle)) continue;

      // Extract first direct ATS apply URL from the row
      const urls = [
        ...Array.from(line.matchAll(/href="(https?:\/\/[^"]+)"/gi)).map((m) => m[1]),
        ...Array.from(line.matchAll(/\]\((https?:\/\/[^)]+)\)/gi)).map((m) => m[1]),
      ];
      const atsUrl = urls.find((u) => {
        const lower = u.toLowerCase();
        if (lower.includes('myworkdayjobs.com') || lower.includes('myworkday.com') || lower.includes('icims.com')) return false;
        return DIRECT_ATS_HOSTS.some((h) => lower.includes(h));
      });
      if (!atsUrl) continue;

      const cleanUrl = this.stripTrackingParams(atsUrl);
      if (seenUrls.has(cleanUrl)) continue;
      seenUrls.add(cleanUrl);

      if (locationText && !this.isUsOrRemote([locationText])) continue;

      results.push({
        sourceJobId: `${boardSlug}_${Buffer.from(cleanUrl).toString('base64url').slice(0, 24)}`,
        boardSlug,
        companyName,
        jobTitle,
        locationText: locationText || 'United States',
        departmentName: 'New Grad / Early Career',
        descriptionText: `${jobTitle} at ${companyName} (New Grad / Early Career Software Engineering)`,
        applyUrl: cleanUrl,
        postedAtUtc: new Date(),
        updatedAtUtc: null,
        compensationText: cells[3] && /\$/.test(cells[3]) ? stripTags(cells[3]) : null,
      });
    }

    return results;
  }

  private isUsOrRemote(locations: string[]): boolean {
    return locations.some((loc) => {
      if (US_HINT_RE.test(loc)) return true;
      return !NON_US_ONLY_RE.test(loc);
    });
  }

  private stripTrackingParams(rawUrl: string): string {
    try {
      const parsed = new URL(rawUrl);
      for (const key of [...parsed.searchParams.keys()]) {
        if (key.toLowerCase().startsWith('utm_') || (key.toLowerCase() === 'ref' && /simplify/i.test(parsed.searchParams.get(key) ?? ''))) {
          parsed.searchParams.delete(key);
        }
      }
      return parsed.toString();
    } catch {
      return rawUrl;
    }
  }
}
