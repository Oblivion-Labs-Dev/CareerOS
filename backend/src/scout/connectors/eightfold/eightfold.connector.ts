import { Injectable, Logger } from '@nestjs/common';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';

interface EightfoldPosition {
  id?: string | number;
  displayJobId?: string;
  atsJobId?: string;
  name?: string;
  location?: string | null;
  locations?: string[];
  standardizedLocations?: string[];
  department?: string | null;
  postedTs?: number | null;
  creationTs?: number | null;
  positionUrl?: string;
  workLocationOption?: string | null;
}

interface EightfoldSearchResponse {
  status?: number;
  data?: {
    count?: number;
    positions?: EightfoldPosition[];
  };
}

/**
 * Eightfold AI PCSX public recruiting search connector
 * (powers NVIDIA, PayPal, Qualcomm, Morgan Stanley, Micron, Applied Materials, Lam Research, Starbucks, Dexcom, etc.).
 * boardSlug format: "<host>|<domain>|<companyName>"
 * e.g. "nvidia.eightfold.ai|nvidia.com|NVIDIA"
 */
@Injectable()
export class EightfoldConnector implements IJobBoardConnector {
  private readonly logger = new Logger(EightfoldConnector.name);
  readonly sourceSystem = JobBoardSource.Eightfold;

  private static readonly BROWSER_UA =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const [host, domain, companyName = host] = boardSlug.split('|').map((s) => s.trim());
    if (!host || !domain) {
      throw new Error(`Invalid Eightfold boardSlug '${boardSlug}' — expected "host|domain|companyName"`);
    }

    const results: NormalizedJobListing[] = [];
    const seen = new Set<string>();
    const queries = ['software engineer', 'ai engineer'];
    const maxPagesPerQuery = 10; // up to 100 freshest US roles per query

    for (const query of queries) {
      let start = 0;
      for (let page = 0; page < maxPagesPerQuery; page++) {
        const url =
          `https://${host}/api/pcsx/search` +
          `?domain=${encodeURIComponent(domain)}` +
          `&query=${encodeURIComponent(query)}` +
          `&location=United+States` +
          `&start=${start}`;

        let response: Response;
        try {
          response = await fetch(url, {
            signal: AbortSignal.timeout(Math.max(SCOUT_CONFIG.httpTimeoutMs, 15_000)),
            headers: {
              'User-Agent': EightfoldConnector.BROWSER_UA,
              Accept: 'application/json',
            },
          });
        } catch (err) {
          if (page === 0 && results.length === 0) {
            this.logger.error(`Eightfold fetch failed for '${boardSlug}': ${(err as Error).message}`);
            throw err;
          }
          break;
        }

        if (!response.ok) {
          if (response.status === 429) {
            this.logger.warn(`Eightfold rate-limited (429) for '${boardSlug}' at start=${start}`);
            break;
          }
          if (page === 0 && results.length === 0) {
            throw new Error(`Eightfold API ${response.status} for '${boardSlug}'`);
          }
          break;
        }

        const payload = (await response.json()) as EightfoldSearchResponse;
        const positions = payload.data?.positions ?? [];
        if (positions.length === 0) break;

        for (const p of positions) {
          const id = String(p.id ?? p.atsJobId ?? p.displayJobId ?? '').trim();
          const title = (p.name ?? '').trim();
          if (!id || !title || seen.has(id)) continue;
          seen.add(id);

          const locs = p.locations?.length
            ? p.locations
            : p.standardizedLocations?.length
              ? p.standardizedLocations
              : p.location
                ? [p.location]
                : [];
          const locationText = locs.join('; ');
          const relUrl = (p.positionUrl ?? `/careers/job/${id}`).trim();
          const applyUrl = relUrl.startsWith('http')
            ? relUrl
            : `https://${host}${relUrl.startsWith('/') ? '' : '/'}${relUrl}`;
          const ts = p.postedTs ?? p.creationTs ?? null;

          results.push({
            sourceJobId: id,
            boardSlug,
            companyName,
            jobTitle: title,
            locationText,
            departmentName: p.department ?? null,
            descriptionText: `${title} at ${companyName}${p.department ? ` (${p.department})` : ''}${locationText ? ` — ${locationText}` : ''}`,
            applyUrl,
            postedAtUtc: ts ? new Date(ts * 1000) : null,
            updatedAtUtc: null,
            compensationText: null,
          });
        }

        start += positions.length;
        const totalCount = payload.data?.count ?? 0;
        if (totalCount > 0 && start >= totalCount) break;
        if (positions.length < 10) break;

        await new Promise<void>((resolve) => setTimeout(resolve, 250));
      }
    }

    return results;
  }
}
