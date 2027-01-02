import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { AshbyJobBoardResponse } from './ashby-response.types';

@Injectable()
export class AshbyConnector implements IJobBoardConnector {
  private readonly logger = new Logger(AshbyConnector.name);
  readonly sourceSystem = JobBoardSource.Ashby;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const url = `https://api.ashbyhq.com/posting-api/job-board/${boardSlug}`;

    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent },
      });
    } catch (err) {
      this.logger.error(`Ashby fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`Ashby API ${response.status} for board '${boardSlug}'`);
    }

    const data = (await response.json()) as AshbyJobBoardResponse;

    return (data.jobs ?? []).map((job) => ({
      sourceJobId: job.id,
      boardSlug,
      companyName: boardSlug,
      jobTitle: job.title,
      locationText: job.isRemote ? 'Remote' : (job.location ?? ''),
      departmentName: job.department ?? job.team ?? null,
      descriptionText: job.descriptionPlain ?? (job.descriptionHtml ? stripHtml(job.descriptionHtml) : ''),
      applyUrl: job.applyUrl,
      postedAtUtc: job.publishedAt ? new Date(job.publishedAt) : null,
      updatedAtUtc: job.publishedAt ? new Date(job.publishedAt) : null,
      compensationText: null,
    }));
  }
}
