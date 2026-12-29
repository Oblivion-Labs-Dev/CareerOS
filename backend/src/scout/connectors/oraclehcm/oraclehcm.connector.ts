import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';

interface OracleHcmRequisition {
  Id?: string;
  Title?: string;
  PrimaryLocation?: string;
  PostedDate?: string;
  ShortDescriptionStr?: string;
  Organization?: string;
}

interface OracleHcmResponse {
  items?: Array<{
    TotalJobsCount?: number;
    requisitionList?: OracleHcmRequisition[];
  }>;
}

/**
 * Oracle Cloud HCM public recruiting API connector (powers Oracle, JPMorgan Chase, etc.).
 * boardSlug format: "<host>|<siteNumber>|<companyName>"
 * e.g. "eeho.fa.us2.oraclecloud.com|CX_45001|Oracle"
 */
@Injectable()
export class OracleHcmConnector implements IJobBoardConnector {
  private readonly logger = new Logger(OracleHcmConnector.name);
  readonly sourceSystem = JobBoardSource.OracleHcm;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const [host, siteNumber, companyName = host] = boardSlug.split('|').map((s) => s.trim());
    if (!host || !siteNumber) {
      throw new Error(`Invalid OracleHCM boardSlug '${boardSlug}' — expected "host|siteNumber|companyName"`);
    }

    const results: NormalizedJobListing[] = [];
    const seen = new Set<string>();
    const pageSize = 25;
    const maxPages = 8; // up to 200 freshest SWE jobs per enterprise board

    for (let page = 0; page < maxPages; page++) {
      const offset = page * pageSize;
      const url =
        `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions` +
        `?onlyData=true&expand=requisitionList.secondaryLocations` +
        `&finder=findReqs;siteNumber=${encodeURIComponent(siteNumber)},limit=${pageSize},offset=${offset},keyword=Software%20Engineer`;

      let response: Response;
      try {
        response = await fetch(url, {
          signal: AbortSignal.timeout(Math.max(SCOUT_CONFIG.httpTimeoutMs, 15_000)),
          headers: { 'User-Agent': SCOUT_CONFIG.userAgent, Accept: 'application/json' },
        });
      } catch (err) {
        if (page === 0) {
          this.logger.error(`OracleHCM fetch failed for '${boardSlug}': ${(err as Error).message}`);
          throw err;
        }
        break;
      }

      if (!response.ok) {
        if (page === 0) throw new Error(`OracleHCM API ${response.status} for '${boardSlug}'`);
        break;
      }

      const data = (await response.json()) as OracleHcmResponse;
      const reqs = data.items?.[0]?.requisitionList ?? [];
      if (reqs.length === 0) break;

      for (const r of reqs) {
        const id = String(r.Id ?? '').trim();
        const title = (r.Title ?? '').trim();
        if (!id || !title || seen.has(id)) continue;
        seen.add(id);

        const location = (r.PrimaryLocation ?? '').trim();
        const applyUrl = `https://${host}/hcmUI/CandidateExperience/en/sites/${siteNumber}/job/${id}`;

        results.push({
          sourceJobId: id,
          boardSlug,
          companyName,
          jobTitle: title,
          locationText: location,
          departmentName: r.Organization ?? null,
          descriptionText: (r.ShortDescriptionStr ?? `${title} at ${companyName}`).trim(),
          applyUrl,
          postedAtUtc: r.PostedDate ? new Date(r.PostedDate) : null,
          updatedAtUtc: null,
          compensationText: null,
        });
      }

      if (reqs.length < pageSize) break;
    }

    return results;
  }
}
