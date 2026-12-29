import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { stripHtml } from '../../utils/html-strip.util';
import { IJobBoardConnector } from '../connector.interface';

interface PinpointPosting {
  id: string;
  title: string;
  url: string;
  application_url?: string | null;
  workplace_type?: string | null;
  workplace_type_text?: string | null;
  description?: string | null;
  compensation?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  location?: { name?: string | null; city?: string | null; province?: string | null } | null;
  job?: {
    department?: { name?: string | null } | null;
  } | null;
}

interface PinpointResponse {
  data?: PinpointPosting[];
}

/**
 * Pinpoint Public Postings JSON API connector.
 * Official unauthenticated JSON endpoint: https://{slug}.pinpointhq.com/postings.json
 */
@Injectable()
export class PinpointConnector implements IJobBoardConnector {
  private readonly logger = new Logger(PinpointConnector.name);
  readonly sourceSystem = JobBoardSource.Pinpoint;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const url = `https://${boardSlug}.pinpointhq.com/postings.json`;
    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/json' },
      });
    } catch (err) {
      this.logger.error(`Pinpoint fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }

    if (!response.ok) {
      throw new Error(`Pinpoint API ${response.status} for board '${boardSlug}'`);
    }

    const data = (await response.json()) as PinpointResponse;
    return (data.data ?? []).map((p) => {
      const isRemote = /remote/i.test(p.workplace_type ?? p.workplace_type_text ?? '');
      const locName = p.location?.name || [p.location?.city, p.location?.province].filter(Boolean).join(', ');
      const locationText = isRemote ? (locName ? `Remote · ${locName}` : 'Remote') : locName;

      return {
        sourceJobId: String(p.id),
        boardSlug,
        companyName: boardSlug,
        jobTitle: p.title,
        locationText,
        departmentName: p.job?.department?.name ?? null,
        descriptionText: p.description ? stripHtml(p.description) : '',
        applyUrl: p.application_url || p.url,
        postedAtUtc: p.created_at ? new Date(p.created_at) : null,
        updatedAtUtc: p.updated_at ? new Date(p.updated_at) : null,
        compensationText: p.compensation ?? null,
      };
    });
  }
}
