import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';

interface WorkableWidgetJob {
  shortcode: string;
  title: string;
  department?: string;
  city?: string;
  state?: string;
  country?: string;
  telecommuting?: boolean;
  url?: string;
  application_url?: string;
  published_on?: string;
}

interface WorkableWidgetResponse {
  name?: string;
  jobs?: WorkableWidgetJob[];
}

/**
 * Workable Public Widget API connector.
 * Official unauthenticated JSON endpoint: https://apply.workable.com/api/v1/widget/accounts/{slug}
 * Direct apply forms with zero login/Cloudflare blocks.
 */
@Injectable()
export class WorkableConnector implements IJobBoardConnector {
  private readonly logger = new Logger(WorkableConnector.name);
  readonly sourceSystem = JobBoardSource.Workable;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const url = `https://apply.workable.com/api/v1/widget/accounts/${boardSlug}`;
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/json' },
      });
    } catch (err) {
      this.logger.error(`Workable fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`Workable API ${response.status} for board '${boardSlug}'`);
    }

    const data = (await response.json()) as WorkableWidgetResponse;
    const companyName = data.name ?? boardSlug;

    return (data.jobs ?? []).map((job) => {
      const locParts = [job.city, job.state, job.country].filter(Boolean);
      const locationText = job.telecommuting
        ? locParts.length > 0
          ? `Remote · ${locParts.join(', ')}`
          : 'Remote'
        : locParts.join(', ');

      return {
        sourceJobId: job.shortcode,
        boardSlug,
        companyName,
        jobTitle: job.title,
        locationText,
        departmentName: job.department ?? null,
        descriptionText: '',
        applyUrl: job.application_url || `https://apply.workable.com/${boardSlug}/j/${job.shortcode}/apply/`,
        postedAtUtc: job.published_on ? new Date(job.published_on) : null,
        updatedAtUtc: job.published_on ? new Date(job.published_on) : null,
        compensationText: null,
      };
    });
  }
}
