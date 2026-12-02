import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { IJobBoardConnector } from '../connector.interface';

const MAX_PAGES = 5;

interface JibeJobItem {
  data?: {
    slug?: string;
    req_id?: string;
    title?: string;
    description?: string;
    full_location?: string;
    short_location?: string;
    city?: string;
    state?: string;
    country?: string;
    categories?: Array<{ name?: string }>;
    apply_url?: string;
    posted_date?: string;
    update_date?: string;
  };
}

/**
 * iCIMS Career Portal connector.
 * Supports boardSlug as subdomain prefix (`jobs-hyland` or `careers`) or full hostname (`jobs-hyland.icims.com`).
 * Strategy 1: Paginated classic iCIMS search HTML (`/jobs/search?ss=1&in_iframe=1&pr={page}`).
 * Strategy 2: Jibe/iCIMS JSON API (`/api/jobs?limit=50&page={page}`) used by newer iCIMS portals (e.g. `careers.icims.com`).
 * Strategy 3: XML sitemap fallback (`/jobs/sitemap.xml`, `/sitemap.xml`).
 */
@Injectable()
export class IcimsConnector implements IJobBoardConnector {
  private readonly logger = new Logger(IcimsConnector.name);
  readonly sourceSystem = JobBoardSource.Icims;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const host = this.normalizeHost(boardSlug);
    const listings = new Map<string, NormalizedJobListing>();

    // Strategy 1: Classic iCIMS search HTML
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = `https://${host}/jobs/search?ss=1&in_iframe=1&pr=${page}`;
      let html = '';
      try {
        const res = await fetch(url, {
          signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        });
        if (!res.ok) break;
        html = await res.text();
      } catch (err) {
        if (page === 0) {
          this.logger.debug(`iCIMS search fetch failed for '${host}': ${(err as Error).message}`);
        }
        break;
      }

      const added = this.parseSearchHtml(html, host, boardSlug, listings);
      if (added === 0) break;
    }

    if (listings.size > 0) {
      return [...listings.values()];
    }

    // Strategy 2: Jibe/iCIMS JSON API (`/api/jobs`)
    for (let page = 1; page <= 3; page++) {
      try {
        const res = await fetch(`https://${host}/api/jobs?limit=50&page=${page}`, {
          signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
          headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/json' },
        });
        if (!res.ok) break;
        const data = (await res.json()) as { jobs?: JibeJobItem[] };
        const items = data.jobs ?? [];
        if (items.length === 0) break;

        for (const item of items) {
          const d = item.data;
          if (!d?.title) continue;
          const id = d.req_id || d.slug || `${listings.size}`;
          if (listings.has(id)) continue;
          const loc =
            d.full_location ||
            d.short_location ||
            [d.city, d.state, d.country].filter(Boolean).join(', ');
          listings.set(id, {
            sourceJobId: id,
            boardSlug,
            companyName: this.inferCompanyName(host),
            jobTitle: d.title,
            locationText: loc,
            departmentName: d.categories?.[0]?.name ?? null,
            descriptionText: d.description ? stripHtml(d.description) : '',
            applyUrl: d.apply_url || `https://${host}/jobs/${d.slug ?? id}`,
            postedAtUtc: d.posted_date ? new Date(d.posted_date) : null,
            updatedAtUtc: d.update_date ? new Date(d.update_date) : null,
            compensationText: null,
          });
        }
        if (items.length < 50) break;
      } catch {
        break;
      }
    }

    if (listings.size > 0) {
      return [...listings.values()];
    }

    // Strategy 3: Sitemap XML fallback
    for (const sitemapPath of ['/jobs/sitemap.xml', '/sitemap.xml']) {
      try {
        const res = await fetch(`https://${host}${sitemapPath}`, {
          signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
          headers: {
            'User-Agent': SCOUT_CONFIG.userAgent,
            Accept: 'application/xml,text/xml,*/*',
          },
        });
        if (!res.ok) continue;
        const xml = await res.text();
        this.parseSitemapXml(xml, host, boardSlug, listings);
        if (listings.size > 0) {
          return [...listings.values()];
        }
      } catch (err) {
        this.logger.debug(`iCIMS sitemap fallback failed for '${host}${sitemapPath}': ${(err as Error).message}`);
      }
    }

    return [...listings.values()];
  }

  private normalizeHost(boardSlug: string): string {
    let clean = boardSlug.trim().replace(/^https?:\/\//i, '').split('/')[0] ?? '';
    if (!clean.toLowerCase().includes('.icims.com')) {
      clean = `${clean}.icims.com`;
    }
    return clean;
  }

  private parseSearchHtml(
    html: string,
    host: string,
    boardSlug: string,
    out: Map<string, NormalizedJobListing>,
  ): number {
    let added = 0;
    const companyName = this.inferCompanyName(host);
    const linkRe = /<a[^>]+href=["']([^"']*\/jobs\/(\d+)\/([^"'/?#]+)\/job[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;

    let match: RegExpExecArray | null;
    while ((match = linkRe.exec(html)) !== null) {
      const href = match[1]!;
      const jobId = match[2]!;
      const urlSlug = match[3]!;
      const innerText = stripHtml(match[4]!).replace(/\s+/g, ' ').trim();

      if (out.has(jobId)) continue;

      const cleanedTitle = innerText.replace(/^Job Title\s+/i, '').trim();
      const title =
        cleanedTitle && !/^(view|apply|details|read more)$/i.test(cleanedTitle)
          ? cleanedTitle
          : this.slugToTitle(urlSlug);

      const windowAfter = html.slice(match.index, Math.min(html.length, match.index + 900));
      const locMatch = windowAfter.match(
        /(?:Job Locations?|Location)\s*<\/[^>]+>\s*<[^>]+>([\s\S]*?)<\/[^>]+>/i,
      );
      const locationText = locMatch ? stripHtml(locMatch[1]!).replace(/\s+/g, ' ').trim() : '';

      const applyUrl = href.startsWith('http')
        ? href.split('?')[0]!
        : `https://${host}${href.startsWith('/') ? '' : '/'}${href.split('?')[0]!}`;

      out.set(jobId, {
        sourceJobId: jobId,
        boardSlug,
        companyName,
        jobTitle: title,
        locationText,
        departmentName: null,
        descriptionText: '',
        applyUrl,
        postedAtUtc: null,
        updatedAtUtc: null,
        compensationText: null,
      });
      added++;
    }

    return added;
  }

  private parseSitemapXml(
    xml: string,
    host: string,
    boardSlug: string,
    out: Map<string, NormalizedJobListing>,
  ): void {
    const companyName = this.inferCompanyName(host);
    const urlBlockRe = /<url>([\s\S]*?)<\/url>/gi;
    let blockMatch: RegExpExecArray | null;

    while ((blockMatch = urlBlockRe.exec(xml)) !== null) {
      const block = blockMatch[1]!;
      const locMatch = block.match(/<loc>\s*(.*?)\s*<\/loc>/i);
      if (!locMatch) continue;
      const loc = locMatch[1]!.trim();
      const jobMatch = loc.match(/\/jobs\/(\d+)\/([^/?#]+)\/job/i);
      if (!jobMatch) continue;

      const jobId = jobMatch[1]!;
      const slug = jobMatch[2]!;
      if (out.has(jobId)) continue;

      const lastModMatch = block.match(/<lastmod>\s*(.*?)\s*<\/lastmod>/i);
      const updatedAtUtc = lastModMatch?.[1] ? new Date(lastModMatch[1].trim()) : null;

      out.set(jobId, {
        sourceJobId: jobId,
        boardSlug,
        companyName,
        jobTitle: this.slugToTitle(slug),
        locationText: '',
        departmentName: null,
        descriptionText: '',
        applyUrl: loc,
        postedAtUtc: updatedAtUtc,
        updatedAtUtc,
        compensationText: null,
      });
    }
  }

  private slugToTitle(slug: string): string {
    return decodeURIComponent(slug)
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
  }

  private inferCompanyName(host: string): string {
    const sub = host.split('.')[0] ?? host;
    const stripped = sub
      .replace(/^(careers|jobs)[-_]?/i, '')
      .replace(/[-_]?jobs$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    return stripped || 'iCIMS';
  }
}
