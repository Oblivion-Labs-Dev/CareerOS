import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { IJobBoardConnector } from '../connector.interface';

interface JSearchJob {
  job_id?: string;
  employer_name?: string;
  job_title?: string;
  job_city?: string;
  job_state?: string;
  job_country?: string;
  job_is_remote?: boolean;
  job_description?: string;
  job_apply_link?: string;
  job_posted_at_datetime_utc?: string;
}

interface AdzunaJob {
  id?: string | number;
  title?: string;
  company?: { display_name?: string };
  location?: { display_name?: string };
  category?: { label?: string };
  description?: string;
  redirect_url?: string;
  created?: string;
  salary_min?: number;
  salary_max?: number;
}

/**
 * Indeed connector.
 * Accepts boardSlug formatted as `query|location` (e.g. `Software Engineer|Seattle, WA`).
 * Uses compliant API strategies first (`RAPIDAPI_KEY` JSearch, `ADZUNA_APP_ID`/`ADZUNA_APP_KEY`),
 * then attempts public Indeed RSS (`https://www.indeed.com/rss?q=...&l=...`).
 * Never attempts to bypass CAPTCHAs or anti-bot walls; logs clearly and returns [] if blocked.
 */
@Injectable()
export class IndeedConnector implements IJobBoardConnector {
  private readonly logger = new Logger(IndeedConnector.name);
  readonly sourceSystem = JobBoardSource.Indeed;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const [rawQuery, rawLocation] = boardSlug.split('|');
    const query = (rawQuery ?? 'Software Engineer').trim();
    const location = (rawLocation ?? 'United States').trim();

    // Strategy A: RapidAPI JSearch (aggregates Indeed/LinkedIn/Glassdoor via official API)
    const rapidKey = process.env.RAPIDAPI_KEY?.trim();
    if (rapidKey) {
      const jobs = await this.fetchViaJSearch(query, location, boardSlug, rapidKey).catch((err) => {
        this.logger.warn(`Indeed/JSearch failed for '${boardSlug}': ${(err as Error).message}`);
        return [] as NormalizedJobListing[];
      });
      if (jobs.length > 0) return jobs;
    }

    // Strategy B: Adzuna Jobs API (free tier)
    const adzunaId = process.env.ADZUNA_APP_ID?.trim();
    const adzunaKey = process.env.ADZUNA_APP_KEY?.trim();
    if (adzunaId && adzunaKey) {
      const jobs = await this.fetchViaAdzuna(query, location, boardSlug, adzunaId, adzunaKey).catch((err) => {
        this.logger.warn(`Indeed/Adzuna fallback failed for '${boardSlug}': ${(err as Error).message}`);
        return [] as NormalizedJobListing[];
      });
      if (jobs.length > 0) return jobs;
    }

    // Strategy C: Public Indeed RSS feed (no CAPTCHA/bot bypass; graceful empty return if blocked)
    return this.fetchViaPublicRss(query, location, boardSlug);
  }

  private async fetchViaJSearch(
    query: string,
    location: string,
    boardSlug: string,
    apiKey: string,
  ): Promise<NormalizedJobListing[]> {
    const q = encodeURIComponent(`${query} in ${location}`);
    const url = `https://jsearch.p.rapidapi.com/search?query=${q}&num_pages=2`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
      headers: {
        'X-RapidAPI-Key': apiKey,
        'X-RapidAPI-Host': 'jsearch.p.rapidapi.com',
        'User-Agent': SCOUT_CONFIG.userAgent,
      },
    });
    if (!res.ok) {
      throw new Error(`JSearch HTTP ${res.status}`);
    }
    const payload = (await res.json()) as { data?: JSearchJob[] };
    return (payload.data ?? [])
      .filter((j) => Boolean(j.job_id && j.job_title && j.job_apply_link))
      .map((j) => {
        const loc = [j.job_city, j.job_state, j.job_country].filter(Boolean).join(', ');
        return {
          sourceJobId: j.job_id!,
          boardSlug,
          companyName: j.employer_name ?? 'Indeed Employer',
          jobTitle: j.job_title!,
          locationText: j.job_is_remote ? (loc ? `Remote · ${loc}` : 'Remote') : loc,
          departmentName: null,
          descriptionText: j.job_description ?? '',
          applyUrl: j.job_apply_link!,
          postedAtUtc: j.job_posted_at_datetime_utc ? new Date(j.job_posted_at_datetime_utc) : null,
          updatedAtUtc: null,
          compensationText: null,
        };
      });
  }

  private async fetchViaAdzuna(
    query: string,
    location: string,
    boardSlug: string,
    appId: string,
    appKey: string,
  ): Promise<NormalizedJobListing[]> {
    const url =
      `https://api.adzuna.com/v1/api/jobs/us/search/1?app_id=${encodeURIComponent(appId)}` +
      `&app_key=${encodeURIComponent(appKey)}&what=${encodeURIComponent(query)}` +
      `&where=${encodeURIComponent(location)}&results_per_page=50`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
      headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Adzuna HTTP ${res.status}`);
    }
    const payload = (await res.json()) as { results?: AdzunaJob[] };
    return (payload.results ?? [])
      .filter((j) => Boolean(j.id && j.title && j.redirect_url))
      .map((j) => ({
        sourceJobId: String(j.id),
        boardSlug,
        companyName: j.company?.display_name ?? 'Indeed / Aggregator',
        jobTitle: stripHtml(j.title!),
        locationText: j.location?.display_name ?? location,
        departmentName: j.category?.label ?? null,
        descriptionText: j.description ? stripHtml(j.description) : '',
        applyUrl: j.redirect_url!,
        postedAtUtc: j.created ? new Date(j.created) : null,
        updatedAtUtc: null,
        compensationText:
          j.salary_min && j.salary_max ? `$${Math.round(j.salary_min)} - $${Math.round(j.salary_max)}` : null,
      }));
  }

  private async fetchViaPublicRss(
    query: string,
    location: string,
    boardSlug: string,
  ): Promise<NormalizedJobListing[]> {
    const url = `https://www.indeed.com/rss?q=${encodeURIComponent(query)}&l=${encodeURIComponent(location)}`;
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: {
          'User-Agent': SCOUT_CONFIG.userAgent,
          Accept: 'application/rss+xml,application/xml,text/xml;q=0.9,*/*;q=0.8',
        },
      });
      const body = await res.text();
      if (!res.ok || !body.toLowerCase().includes('<rss')) {
        this.logger.warn(
          `Indeed public RSS blocked or unavailable (HTTP ${res.status}) for '${boardSlug}'. ` +
            `Set RAPIDAPI_KEY (JSearch) or ADZUNA_APP_ID/ADZUNA_APP_KEY in backend/.env for API-backed Indeed jobs.`,
        );
        return [];
      }
      return this.parseRssXml(body, boardSlug, location);
    } catch (err) {
      this.logger.warn(
        `Indeed RSS request failed for '${boardSlug}': ${(err as Error).message}. ` +
          `Set RAPIDAPI_KEY or ADZUNA_APP_ID/ADZUNA_APP_KEY in backend/.env to enable API-backed search.`,
      );
      return [];
    }
  }

  private parseRssXml(xml: string, boardSlug: string, defaultLoc: string): NormalizedJobListing[] {
    const jobs: NormalizedJobListing[] = [];
    const itemRe = /<item>([\s\S]*?)<\/item>/gi;
    let match: RegExpExecArray | null;

    while ((match = itemRe.exec(xml)) !== null) {
      const block = match[1]!;
      const rawTitle = this.xmlTag(block, 'title');
      const link = this.xmlTag(block, 'link');
      const pubDate = this.xmlTag(block, 'pubDate');
      const source = this.xmlTag(block, 'source');
      const rawDesc = this.xmlTag(block, 'description');

      if (!rawTitle || !link) continue;
      const jkMatch = link.match(/[?&]jk=([a-zA-Z0-9]+)/i);
      const sourceJobId = jkMatch?.[1] ?? Buffer.from(link).toString('base64url').slice(0, 20);

      // Indeed RSS titles often look like "Software Engineer - Acme Corp - Seattle, WA"
      const parts = rawTitle.split(' - ').map((s) => s.trim());
      const jobTitle = parts[0] ?? rawTitle;
      const companyName = source || parts[1] || 'Indeed Employer';
      const locationText = parts[2] || defaultLoc;

      jobs.push({
        sourceJobId,
        boardSlug,
        companyName,
        jobTitle,
        locationText,
        departmentName: null,
        descriptionText: rawDesc ? stripHtml(rawDesc) : '',
        applyUrl: link,
        postedAtUtc: pubDate ? new Date(pubDate) : null,
        updatedAtUtc: null,
        compensationText: null,
      });
    }

    return jobs;
  }

  private xmlTag(block: string, tag: string): string {
    const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
    const m = block.match(re);
    if (!m?.[1]) return '';
    return m[1]
      .replace(/^<!\[CDATA\[/, '')
      .replace(/\]\]>$/, '')
      .trim();
  }
}
