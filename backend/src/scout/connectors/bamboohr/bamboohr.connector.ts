import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';

interface BambooHRJob {
  id: string | number;
  jobOpeningName: string;
  departmentLabel?: string | null;
  location?: {
    city?: string | null;
    state?: string | null;
    country?: string | null;
  } | null;
  isRemote?: boolean;
}

interface BambooHRResponse {
  result?: BambooHRJob[];
}

/**
 * BambooHR Careers Public JSON API connector.
 * Endpoint: https://{slug}.bamboohr.com/careers/list
 * Nonexistent subdomains redirect to www.bamboohr.com HTML, so Content-Type must be JSON.
 */
@Injectable()
export class BambooHRConnector implements IJobBoardConnector {
  private readonly logger = new Logger(BambooHRConnector.name);
  readonly sourceSystem = JobBoardSource.BambooHR;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const cleanSlug = boardSlug
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\.bamboohr\.com.*$/i, '')
      .split('/')[0] ?? '';
    const url = `https://${cleanSlug}.bamboohr.com/careers/list`;

    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/json' },
      });
    } catch (err) {
      this.logger.error(`BambooHR fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`BambooHR API ${response.status} for board '${boardSlug}'`);
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      throw new Error(`BambooHR non-JSON response (${contentType || 'unknown'}) for board '${boardSlug}'`);
    }

    const data = (await response.json()) as BambooHRResponse;
    return (data.result ?? [])
      .filter((j) => j?.id && j?.jobOpeningName)
      .map((j) => {
        const parts = [j.location?.city, j.location?.state, j.location?.country].filter(Boolean);
        const baseLoc = parts.join(', ');
        const locationText = j.isRemote ? (baseLoc ? `Remote · ${baseLoc}` : 'Remote') : baseLoc;

        return {
          sourceJobId: String(j.id),
          boardSlug,
          companyName: cleanSlug,
          jobTitle: j.jobOpeningName,
          locationText,
          departmentName: j.departmentLabel ?? null,
          descriptionText: `${j.jobOpeningName}${j.departmentLabel ? ` (${j.departmentLabel})` : ''}`,
          applyUrl: `https://${cleanSlug}.bamboohr.com/careers/${j.id}`,
          postedAtUtc: null,
          updatedAtUtc: null,
          compensationText: null,
        };
      });
  }
}
