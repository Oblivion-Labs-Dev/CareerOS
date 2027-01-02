import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { IJobBoardConnector } from '../connector.interface';

/**
 * Jobvite connector.
 * Accepts vanity company slug (e.g. `logitech`) or `eid:{companyEId}`.
 * 1. Resolves companyEId from `https://jobs.jobvite.com/{slug}/jobs` (and parses HTML rows as backup).
 * 2. Fetches official XML feed `https://app.jobvite.com/CompanyJobs/Xml.aspx?c={companyEId}`.
 * 3. Falls back to HTML-parsed listings if XML is unavailable/throttled.
 */
@Injectable()
export class JobviteConnector implements IJobBoardConnector {
  private readonly logger = new Logger(JobviteConnector.name);
  readonly sourceSystem = JobBoardSource.Jobvite;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const cleanSlug = boardSlug.trim().replace(/^https?:\/\/jobs\.jobvite\.com\//i, '').split('/')[0] ?? '';
    let companyEId: string | null = null;
    let htmlFallback: NormalizedJobListing[] = [];

    if (cleanSlug.toLowerCase().startsWith('eid:')) {
      companyEId = cleanSlug.slice(4).trim();
    } else {
      for (const path of [`https://jobs.jobvite.com/${cleanSlug}/jobs`, `https://jobs.jobvite.com/${cleanSlug}`]) {
        try {
          const res = await fetch(path, {
            signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
              Accept: 'text/html,application/xhtml+xml,*/*',
            },
          });
          if (!res.ok) continue;
          const html = await res.text();
          companyEId = this.extractCompanyEId(html);
          htmlFallback = this.parseJobviteHtml(html, cleanSlug, boardSlug);
          if (companyEId || htmlFallback.length > 0) break;
        } catch (err) {
          this.logger.debug(`Jobvite page fetch failed for '${path}': ${(err as Error).message}`);
        }
      }
    }

    if (companyEId) {
      try {
        const xmlUrl = `https://app.jobvite.com/CompanyJobs/Xml.aspx?c=${encodeURIComponent(companyEId)}`;
        const xmlRes = await fetch(xmlUrl, {
          signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
          headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/xml,text/xml,*/*' },
        });
        if (xmlRes.ok) {
          const xml = await xmlRes.text();
          const parsed = this.parseJobviteXml(xml, cleanSlug, boardSlug);
          if (parsed.length > 0) return parsed;
        } else {
          this.logger.warn(`Jobvite XML feed returned ${xmlRes.status} for '${boardSlug}', using HTML fallback`);
        }
      } catch (err) {
        this.logger.warn(`Jobvite XML feed failed for '${boardSlug}': ${(err as Error).message}`);
      }
    }

    if (htmlFallback.length > 0) {
      return htmlFallback;
    }

    if (!companyEId) {
      throw new Error(`Jobvite could not resolve listings or companyEId for '${boardSlug}'`);
    }

    return [];
  }

  private extractCompanyEId(html: string): string | null {
    const patterns = [
      /companyEId\s*[:=]\s*['"]([A-Za-z0-9_-]{5,})['"]/i,
      /CompanyJobs\/Xml\.aspx\?c=([A-Za-z0-9_-]{5,})/i,
      /data-company-eid=["']([A-Za-z0-9_-]{5,})["']/i,
      /"companyId"\s*:\s*"([A-Za-z0-9_-]{5,})"/i,
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m?.[1]) return m[1];
    }
    return null;
  }

  private parseJobviteXml(xml: string, cleanSlug: string, boardSlug: string): NormalizedJobListing[] {
    const companyName = cleanSlug.replace(/^eid:/i, '');
    const jobs: NormalizedJobListing[] = [];
    const jobBlockRe = /<job>([\s\S]*?)<\/job>/gi;

    let match: RegExpExecArray | null;
    while ((match = jobBlockRe.exec(xml)) !== null) {
      const block = match[1]!;
      const id = this.xmlTag(block, 'id');
      const title = this.xmlTag(block, 'title');
      if (!id || !title) continue;

      const category = this.xmlTag(block, 'category') || null;
      const location = this.xmlTag(block, 'location');
      const rawDesc = this.xmlTag(block, 'description');
      const detailUrl = this.xmlTag(block, 'detail-url');
      const applyUrl = this.xmlTag(block, 'apply-url') || detailUrl || `https://jobs.jobvite.com/${cleanSlug}/job/${id}`;
      const dateStr = this.xmlTag(block, 'date');

      jobs.push({
        sourceJobId: id,
        boardSlug,
        companyName,
        jobTitle: title,
        locationText: location,
        departmentName: category,
        descriptionText: rawDesc ? stripHtml(rawDesc) : '',
        applyUrl,
        postedAtUtc: dateStr ? this.safeDate(dateStr) : null,
        updatedAtUtc: null,
        compensationText: null,
      });
    }

    return jobs;
  }

  private parseJobviteHtml(html: string, cleanSlug: string, boardSlug: string): NormalizedJobListing[] {
    const seen = new Map<string, NormalizedJobListing>();
    const linkRe = /<a[^>]+href=["']([^"']*\/job\/([A-Za-z0-9_-]+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;

    let match: RegExpExecArray | null;
    while ((match = linkRe.exec(html)) !== null) {
      const href = match[1]!;
      const jobId = match[2]!;
      const title = stripHtml(match[3]!).replace(/\s+/g, ' ').trim();
      if (!title || seen.has(jobId)) continue;

      const windowAfter = html.slice(match.index, Math.min(html.length, match.index + 600));
      const locMatch = windowAfter.match(/class=["'][^"']*jv-job-list-location[^"']*["'][^>]*>([\s\S]*?)<\/(?:td|div|span)>/i);
      const locationText = locMatch ? stripHtml(locMatch[1]!).replace(/\s+/g, ' ').trim() : '';

      const applyUrl = href.startsWith('http')
        ? href
        : `https://jobs.jobvite.com${href.startsWith('/') ? '' : '/'}${href}`;

      seen.set(jobId, {
        sourceJobId: jobId,
        boardSlug,
        companyName: cleanSlug,
        jobTitle: title,
        locationText,
        departmentName: null,
        descriptionText: '',
        applyUrl,
        postedAtUtc: null,
        updatedAtUtc: null,
        compensationText: null,
      });
    }

    return [...seen.values()];
  }

  private xmlTag(block: string, tag: string): string {
    const re = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i');
    const m = block.match(re);
    if (!m?.[1]) return '';
    return m[1]
      .replace(/^<!\[CDATA\[/, '')
      .replace(/\]\]>$/, '')
      .trim();
  }

  private safeDate(val: string): Date | null {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
}
