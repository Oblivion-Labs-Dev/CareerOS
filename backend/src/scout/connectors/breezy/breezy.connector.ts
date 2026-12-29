import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';

interface BreezyPosting {
  id: string;
  friendly_id?: string;
  name: string;
  url: string;
  published_date?: string | null;
  department?: string | null;
  salary?: string | null;
  company?: { name?: string | null } | null;
  location?: {
    name?: string | null;
    city?: string | null;
    state?: { name?: string | null } | null;
    country?: { name?: string | null } | null;
    is_remote?: boolean;
  } | null;
}

/**
 * BreezyHR Public JSON Feed connector.
 * Official unauthenticated JSON endpoint: https://{slug}.breezy.hr/json
 */
@Injectable()
export class BreezyConnector implements IJobBoardConnector {
  private readonly logger = new Logger(BreezyConnector.name);
  readonly sourceSystem = JobBoardSource.Breezy;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const url = `https://${boardSlug}.breezy.hr/json`;
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/json' },
      });
    } catch (err) {
      this.logger.error(`BreezyHR fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`BreezyHR API ${response.status} for board '${boardSlug}'`);
    }

    const postings = (await response.json()) as BreezyPosting[];
    if (!Array.isArray(postings)) return [];

    return postings.map((p) => {
      const loc = p.location;
      const baseLoc =
        loc?.name || [loc?.city, loc?.state?.name, loc?.country?.name].filter(Boolean).join(', ');
      const locationText = loc?.is_remote ? (baseLoc ? `Remote · ${baseLoc}` : 'Remote') : baseLoc;
      const cleanUrl = (p.url ?? '').replace(/\/$/, '');

      return {
        sourceJobId: String(p.id),
        boardSlug,
        companyName: p.company?.name ?? boardSlug,
        jobTitle: p.name,
        locationText,
        departmentName: p.department ?? null,
        descriptionText: '',
        applyUrl: cleanUrl ? `${cleanUrl}/apply` : `https://${boardSlug}.breezy.hr/p/${p.friendly_id ?? p.id}/apply`,
        postedAtUtc: p.published_date ? new Date(p.published_date) : null,
        updatedAtUtc: p.published_date ? new Date(p.published_date) : null,
        compensationText: p.salary ?? null,
      };
    });
  }
}
