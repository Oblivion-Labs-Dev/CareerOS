import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { IJobBoardConnector } from '../connector.interface';

interface RecruiteeOffer {
  id: number | string;
  slug: string;
  title: string;
  company_name?: string;
  department?: string | null;
  location?: string | null;
  city?: string | null;
  state_name?: string | null;
  country?: string | null;
  remote?: boolean;
  description?: string | null;
  careers_apply_url?: string | null;
  careers_url?: string | null;
  published_at?: string | null;
  updated_at?: string | null;
  min_hours?: number | null;
}

interface RecruiteeResponse {
  offers?: RecruiteeOffer[];
}

/**
 * Recruitee Public Offers API connector.
 * Official unauthenticated JSON endpoint: https://{slug}.recruitee.com/api/offers/
 */
@Injectable()
export class RecruiteeConnector implements IJobBoardConnector {
  private readonly logger = new Logger(RecruiteeConnector.name);
  readonly sourceSystem = JobBoardSource.Recruitee;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const url = `https://${boardSlug}.recruitee.com/api/offers/`;
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/json' },
      });
    } catch (err) {
      this.logger.error(`Recruitee fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`Recruitee API ${response.status} for board '${boardSlug}'`);
    }

    const data = (await response.json()) as RecruiteeResponse;
    return (data.offers ?? []).map((offer) => {
      const locParts = [offer.city, offer.state_name, offer.country].filter(Boolean);
      const baseLoc = offer.location || locParts.join(', ');
      const locationText = offer.remote
        ? baseLoc
          ? `Remote · ${baseLoc}`
          : 'Remote'
        : baseLoc;

      return {
        sourceJobId: String(offer.id),
        boardSlug,
        companyName: offer.company_name ?? boardSlug,
        jobTitle: offer.title,
        locationText,
        departmentName: offer.department ?? null,
        descriptionText: offer.description ? stripHtml(offer.description) : '',
        applyUrl:
          offer.careers_apply_url ||
          offer.careers_url ||
          `https://${boardSlug}.recruitee.com/o/${offer.slug}/c/new`,
        postedAtUtc: offer.published_at ? new Date(offer.published_at) : null,
        updatedAtUtc: offer.updated_at ? new Date(offer.updated_at) : null,
        compensationText: null,
      };
    });
  }
}
