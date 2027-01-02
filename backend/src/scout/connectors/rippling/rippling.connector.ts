import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';

interface RipplingJob {
  uuid: string;
  name: string;
  department?: { id?: string; label?: string } | null;
  url?: string | null;
  workLocation?: { id?: string; label?: string } | null;
}

/**
 * Rippling ATS public JSON job board connector.
 * Endpoint: https://api.rippling.com/platform/api/ats/v1/board/{slug}/jobs
 */
@Injectable()
export class RipplingConnector implements IJobBoardConnector {
  private readonly logger = new Logger(RipplingConnector.name);
  readonly sourceSystem = JobBoardSource.Rippling;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const cleanSlug = boardSlug.trim().replace(/^https?:\/\/ats\.rippling\.com\//i, '').split('/')[0] ?? '';
    const url = `https://api.rippling.com/platform/api/ats/v1/board/${encodeURIComponent(cleanSlug)}/jobs`;
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/json' },
      });
    } catch (err) {
      this.logger.error(`Rippling fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`Rippling API ${response.status} for board '${boardSlug}'`);
    }

    const data = (await response.json()) as RipplingJob[];
    if (!Array.isArray(data)) return [];

    return data
      .filter((job) => job?.uuid && job?.name)
      .map((job) => ({
        sourceJobId: String(job.uuid),
        boardSlug,
        companyName: boardSlug,
        jobTitle: job.name,
        locationText: job.workLocation?.label ?? '',
        departmentName: job.department?.label ?? null,
        descriptionText: `${job.name}${job.department?.label ? ` (${job.department.label})` : ''}`,
        applyUrl: job.url || `https://ats.rippling.com/${cleanSlug}/jobs/${job.uuid}`,
        postedAtUtc: null,
        updatedAtUtc: null,
        compensationText: null,
      }));
  }
}
