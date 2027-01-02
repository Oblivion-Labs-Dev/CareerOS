import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { LeverJobPosting } from './lever-response.types';

@Injectable()
export class LeverConnector implements IJobBoardConnector {
  private readonly logger = new Logger(LeverConnector.name);
  readonly sourceSystem = JobBoardSource.Lever;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const url = `https://api.lever.co/v0/postings/${boardSlug}?mode=json`;

    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent },
      });
    } catch (err) {
      this.logger.error(`Lever fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`Lever API ${response.status} for board '${boardSlug}'`);
    }

    const data = (await response.json()) as LeverJobPosting[];

    return data.map((job) => ({
      sourceJobId: job.id,
      boardSlug,
      companyName: boardSlug,
      jobTitle: job.text,
      locationText: job.categories.location ?? '',
      departmentName: job.categories.department ?? job.categories.team ?? null,
      descriptionText: job.descriptionPlain ? job.descriptionPlain : stripHtml(job.description),
      applyUrl: job.applyUrl,
      postedAtUtc: new Date(job.createdAt),
      updatedAtUtc: new Date(job.updatedAt),
      compensationText: null,
    }));
  }
}
