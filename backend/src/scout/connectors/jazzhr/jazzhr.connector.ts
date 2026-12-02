import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { IJobBoardConnector } from '../connector.interface';

/**
 * JazzHR connector.
 * Primary: keyless XML export feed `https://app.jazz.co/feeds/export/jobs/{slug}`.
 * Fallback: public portal HTML `https://{slug}.applytojob.com/apply`.
 */
@Injectable()
export class JazzHRConnector implements IJobBoardConnector {
  private readonly logger = new Logger(JazzHRConnector.name);
  readonly sourceSystem = JobBoardSource.JazzHR;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const slug = this.normalizeSlug(boardSlug);

    // Primary: XML feed
    try {
      const feedUrl = `https://app.jazz.co/feeds/export/jobs/${encodeURIComponent(slug)}`;
      const res = await fetch(feedUrl, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/xml,text/xml,*/*' },
      });
      if (res.ok) {
        const xml = await res.text();
        const jobs = this.parseXmlFeed(xml, slug, boardSlug);
        if (jobs.length > 0) return jobs;
      } else {
        this.logger.debug(`JazzHR XML feed returned ${res.status} for '${slug}', trying HTML portal`);
      }
    } catch (err) {
      this.logger.debug(`JazzHR XML feed failed for '${slug}': ${(err as Error).message}`);
    }

    // Fallback: applytojob.com HTML portal
    const portalUrl = `https://${slug}.applytojob.com/apply`;
    const htmlRes = await fetch(portalUrl, {
      signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
      headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'text/html,*/*' },
    });
    if (!htmlRes.ok) {
      throw new Error(`JazzHR portal ${htmlRes.status} for board '${boardSlug}'`);
    }

    const html = await htmlRes.text();
    return this.parsePortalHtml(html, slug, boardSlug);
  }

  private normalizeSlug(boardSlug: string): string {
    return boardSlug
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\.applytojob\.com.*$/i, '')
      .split('/')[0] ?? '';
  }

  private parseXmlFeed(xml: string, slug: string, boardSlug: string): NormalizedJobListing[] {
    const jobs: NormalizedJobListing[] = [];
    const jobRe = /<job>([\s\S]*?)<\/job>/gi;

    let match: RegExpExecArray | null;
    while ((match = jobRe.exec(xml)) !== null) {
      const block = match[1]!;
      const title = this.xmlTag(block, 'title');
      const url = this.xmlTag(block, 'url');
      if (!title) continue;

      const id = this.xmlTag(block, 'id') || this.extractJobIdFromUrl(url) || `${slug}_${jobs.length}`;
      const department = this.xmlTag(block, 'department') || null;
      const city = this.xmlTag(block, 'city');
      const state = this.xmlTag(block, 'state');
      const country = this.xmlTag(block, 'country');
      const locationText = [city, state, country].filter(Boolean).join(', ');
      const rawDesc = this.xmlTag(block, 'description');

      jobs.push({
        sourceJobId: id,
        boardSlug,
        companyName: slug,
        jobTitle: title,
        locationText,
        departmentName: department,
        descriptionText: rawDesc ? stripHtml(rawDesc) : '',
        applyUrl: url || `https://${slug}.applytojob.com/apply/${id}`,
        postedAtUtc: null,
        updatedAtUtc: null,
        compensationText: null,
      });
    }

    return jobs;
  }

  private parsePortalHtml(html: string, slug: string, boardSlug: string): NormalizedJobListing[] {
    const seen = new Map<string, NormalizedJobListing>();
    const linkRe = /<a[^>]+href=["']([^"']*\/apply\/([A-Za-z0-9]+)\/([^"'?#]+))["'][^>]*>([\s\S]*?)<\/a>/gi;

    let match: RegExpExecArray | null;
    while ((match = linkRe.exec(html)) !== null) {
      const href = match[1]!;
      const jobId = match[2]!;
      const title = stripHtml(match[4]!).replace(/\s+/g, ' ').trim();
      if (!title || seen.has(jobId)) continue;

      const windowAfter = html.slice(match.index, Math.min(html.length, match.index + 500));
      const locMatch = windowAfter.match(/<li[^>]*>\s*([^<]+,\s*[A-Za-z]{2,}[^<]*)<\/li>/i);
      const locationText = locMatch ? stripHtml(locMatch[1]!).trim() : '';

      const applyUrl = href.startsWith('http')
        ? href
        : `https://${slug}.applytojob.com${href.startsWith('/') ? '' : '/'}${href}`;

      seen.set(jobId, {
        sourceJobId: jobId,
        boardSlug,
        companyName: slug,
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

  private extractJobIdFromUrl(url: string): string | null {
    const m = url.match(/\/apply\/([A-Za-z0-9]+)/i);
    return m?.[1] ?? null;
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
}
