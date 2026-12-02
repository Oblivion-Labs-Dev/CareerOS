import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';
import { SmartRecruitersPosting, SmartRecruitersResponse } from './smartrecruiters-response.types';

const PAGE_SIZE = 100;
const MAX_PAGES = 5; // cap at 500 postings/board to keep a refresh bounded

@Injectable()
export class SmartRecruitersConnector implements IJobBoardConnector {
  private readonly logger = new Logger(SmartRecruitersConnector.name);
  readonly sourceSystem = JobBoardSource.SmartRecruiters;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const postings: SmartRecruitersPosting[] = [];

    // The postings endpoint paginates (offset/limit) — walk a few pages.
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = `https://api.smartrecruiters.com/v1/companies/${boardSlug}/postings?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`;
      let response: Response;
      try {
        response = await fetch(url, {
          signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
          headers: { 'User-Agent': SCOUT_CONFIG.userAgent },
        });
      } catch (err) {
        this.logger.error(`SmartRecruiters fetch failed for '${boardSlug}': ${(err as Error).message}`);
        throw err;
      }

      if (!response.ok) {
        throw new Error(`SmartRecruiters API ${response.status} for board '${boardSlug}'`);
      }

      const data = (await response.json()) as SmartRecruitersResponse;
      const content = data.content ?? [];
      postings.push(...content);
      if (content.length < PAGE_SIZE) break; // last page
    }

    return postings.map((p) => {
      const loc = p.location ?? {};
      const locationText = loc.remote
        ? 'Remote'
        : [loc.city, loc.region, loc.country].filter(Boolean).join(', ');
      return {
        sourceJobId: p.id,
        boardSlug,
        companyName: p.company?.name ?? boardSlug,
        jobTitle: p.name,
        locationText,
        departmentName: p.department?.label ?? p.function?.label ?? null,
        descriptionText: '', // not in the list endpoint; fetched form has it
        applyUrl: `https://jobs.smartrecruiters.com/${boardSlug}/${p.id}`,
        postedAtUtc: p.releasedDate ? new Date(p.releasedDate) : null,
        updatedAtUtc: p.releasedDate ? new Date(p.releasedDate) : null,
        compensationText: null,
      };
    });
  }
}
