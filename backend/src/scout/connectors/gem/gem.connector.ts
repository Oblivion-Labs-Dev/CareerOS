import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { IJobBoardConnector } from '../connector.interface';

interface GemJobPost {
  id: string;
  title: string;
  absolute_url: string;
  content?: string | null;
  location?: { name?: string | null } | null;
  departments?: Array<{ name?: string | null }> | null;
  first_published_at?: string | null;
  updated_at?: string | null;
}

/**
 * Gem ATS public JSON job board connector.
 * Endpoint: https://api.gem.com/job_board/v0/{slug}/job_posts/
 */
@Injectable()
export class GemConnector implements IJobBoardConnector {
  private readonly logger = new Logger(GemConnector.name);
  readonly sourceSystem = JobBoardSource.Gem;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const cleanSlug = boardSlug.trim().replace(/^https?:\/\/jobs\.gem\.com\//i, '').split('/')[0] ?? '';
    const url = `https://api.gem.com/job_board/v0/${encodeURIComponent(cleanSlug)}/job_posts/`;

    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/json' },
      });
    } catch (err) {
      this.logger.error(`Gem fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`Gem API ${response.status} for board '${boardSlug}'`);
    }

    const data = (await response.json()) as GemJobPost[];
    if (!Array.isArray(data)) return [];

    return data
      .filter((j) => j?.id && j?.title && j?.absolute_url)
      .map((j) => ({
        sourceJobId: String(j.id),
        boardSlug,
        companyName: cleanSlug,
        jobTitle: j.title,
        locationText: j.location?.name ?? '',
        departmentName: j.departments?.[0]?.name ?? null,
        descriptionText: j.content ? stripHtml(j.content) : '',
        applyUrl: j.absolute_url,
        postedAtUtc: j.first_published_at ? new Date(j.first_published_at) : null,
        updatedAtUtc: j.updated_at ? new Date(j.updated_at) : null,
        compensationText: null,
      }));
  }
}
