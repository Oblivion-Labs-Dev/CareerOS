import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { IJobBoardConnector } from '../connector.interface';

/**
 * Personio public XML career feed connector.
 * Tries `https://{slug}.jobs.personio.de/xml`, falling back to `.personio.com/xml` on 404.
 */
@Injectable()
export class PersonioConnector implements IJobBoardConnector {
  private readonly logger = new Logger(PersonioConnector.name);
  readonly sourceSystem = JobBoardSource.Personio;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const cleanSlug = boardSlug
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\.jobs\.personio\.(de|com).*$/i, '')
      .split('/')[0] ?? '';

    let tld: 'de' | 'com' = 'de';
    let response: Response;
    try {
      response = await fetch(`https://${cleanSlug}.jobs.personio.de/xml`, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/xml,text/xml,*/*' },
      });
      if (response.status === 404) {
        tld = 'com';
        response = await fetch(`https://${cleanSlug}.jobs.personio.com/xml`, {
          signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
          headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/xml,text/xml,*/*' },
        });
      }
    } catch (err) {
      this.logger.error(`Personio fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`Personio XML ${response.status} for board '${boardSlug}'`);
    }

    const xml = await response.text();
    const jobs: NormalizedJobListing[] = [];
    const posRe = /<position>([\s\S]*?)<\/position>/gi;
    let match: RegExpExecArray | null;

    while ((match = posRe.exec(xml)) !== null) {
      const block = match[1]!;
      const id = this.xmlTag(block, 'id');
      const title = this.xmlTag(block, 'name');
      if (!id || !title) continue;

      const subcompany = this.xmlTag(block, 'subcompany');
      const office = this.xmlTag(block, 'office');
      const department = this.xmlTag(block, 'department') || null;
      const rawDesc = this.xmlTag(block, 'jobDescriptions');
      const createdAt = this.xmlTag(block, 'createdAt');

      jobs.push({
        sourceJobId: id,
        boardSlug,
        companyName: subcompany || cleanSlug,
        jobTitle: title,
        locationText: office,
        departmentName: department,
        descriptionText: rawDesc ? stripHtml(rawDesc) : '',
        applyUrl: `https://${cleanSlug}.jobs.personio.${tld}/job/${id}#apply`,
        postedAtUtc: createdAt ? this.safeDate(createdAt) : null,
        updatedAtUtc: null,
        compensationText: null,
      });
    }

    return jobs;
  }

  private xmlTag(block: string, tag: string): string {
    const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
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
