import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { IJobBoardConnector } from '../connector.interface';

/**
 * Teamtailor public RSS job feed connector.
 * Supports subdomain slug (e.g. `wiser` -> `https://wiser.teamtailor.com/jobs.rss`)
 * or full domain host (e.g. `jobs.storytel.com` -> `https://jobs.storytel.com/jobs.rss`).
 */
@Injectable()
export class TeamtailorConnector implements IJobBoardConnector {
  private readonly logger = new Logger(TeamtailorConnector.name);
  readonly sourceSystem = JobBoardSource.Teamtailor;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const clean = boardSlug.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const rssUrl = clean.includes('.')
      ? `https://${clean}/jobs.rss`
      : `https://${clean}.teamtailor.com/jobs.rss`;

    let response: Response;
    try {
      response = await fetch(rssUrl, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/rss+xml,application/xml,text/xml,*/*' },
      });
    } catch (err) {
      this.logger.error(`Teamtailor fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`Teamtailor RSS ${response.status} for board '${boardSlug}'`);
    }

    const xml = await response.text();
    const jobs: NormalizedJobListing[] = [];
    const itemRe = /<item>([\s\S]*?)<\/item>/gi;
    let match: RegExpExecArray | null;

    while ((match = itemRe.exec(xml)) !== null) {
      const block = match[1]!;
      const title = this.xmlTag(block, 'title');
      const link = this.xmlTag(block, 'link');
      if (!title || !link) continue;

      const guid = this.xmlTag(block, 'guid') || link;
      const rawDesc = this.xmlTag(block, 'description');
      const pubDate = this.xmlTag(block, 'pubDate');
      const city = this.xmlTag(block, 'tt:city');
      const country = this.xmlTag(block, 'tt:country');
      const ttLoc = this.xmlTag(block, 'tt:location');
      const locationText = ttLoc || [city, country].filter(Boolean).join(', ');
      const department = this.xmlTag(block, 'tt:department') || this.xmlTag(block, 'category') || null;

      jobs.push({
        sourceJobId: guid,
        boardSlug,
        companyName: clean.split('.')[0] ?? clean,
        jobTitle: title,
        locationText,
        departmentName: department,
        descriptionText: rawDesc ? stripHtml(rawDesc) : '',
        applyUrl: link,
        postedAtUtc: pubDate ? this.safeDate(pubDate) : null,
        updatedAtUtc: null,
        compensationText: null,
      });
    }

    return jobs;
  }

  private xmlTag(block: string, tag: string): string {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const m = block.match(re);
    if (!m?.[1]) return '';
    return m[1]
      .replace(/^<!\[CDATA\[/, '')
      .replace(/\]\]>$/, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
  }

  private safeDate(val: string): Date | null {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
}
