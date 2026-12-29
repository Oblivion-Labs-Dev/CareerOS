import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { GreenhouseJobsResponse } from './greenhouse-response.types';

@Injectable()
export class GreenhouseConnector implements IJobBoardConnector {
  private readonly logger = new Logger(GreenhouseConnector.name);
  readonly sourceSystem = JobBoardSource.Greenhouse;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const url = `https://boards-api.greenhouse.io/v1/boards/${boardSlug}/jobs?content=true`;

    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent },
      });
    } catch (err) {
      this.logger.error(`Greenhouse fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`Greenhouse API ${response.status} for board '${boardSlug}'`);
    }

    const data = (await response.json()) as GreenhouseJobsResponse;

    return data.jobs.map((job) => ({
      sourceJobId: String(job.id),
      boardSlug,
      companyName: boardSlug,
      jobTitle: job.title,
      locationText: job.location.name,
      departmentName: job.departments[0]?.name ?? null,
      descriptionText: stripHtml(job.content),
      applyUrl: job.absolute_url,
      postedAtUtc: null,
      updatedAtUtc: new Date(job.updated_at),
      compensationText: null,
    }));
  }
}
