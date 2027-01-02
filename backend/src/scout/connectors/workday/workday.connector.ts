import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { SCOUT_CONFIG } from '../../config/scout.config';
import { JobBoardSource } from '../../enums/scout.enums';
import { NormalizedJobListing } from '../../interfaces/normalized-job-listing.interface';
import { IJobBoardConnector } from '../connector.interface';

const execFileAsync = promisify(execFile);

interface WorkdayPosting {
  title: string;
  externalPath: string;
  locationsText?: string | null;
  postedOn?: string | null;
  bulletFields?: string[];
}

interface WorkdayJobsResponse {
  total?: number;
  jobPostings?: WorkdayPosting[];
}

interface ParsedWorkdayTarget {
  tenant: string;
  wdCluster: string;
  site: string;
}

const PAGE_SIZE = 20;
const MAX_PAGES = 10; // cap at 200 postings per board refresh

/**
 * Workday Candidate Experience Site (CXS) JSON API connector.
 * Accepts boardSlug formatted as `{tenant}.{wdCluster}/{site}`
 * (e.g. `nvidia.wd5/NVIDIAExternalCareerSite`) or a full myworkdayjobs.com URL.
 */
@Injectable()
export class WorkdayConnector implements IJobBoardConnector {
  private readonly logger = new Logger(WorkdayConnector.name);
  readonly sourceSystem = JobBoardSource.Workday;

  async fetchListings(boardSlug: string): Promise<NormalizedJobListing[]> {
    const target = this.parseTarget(boardSlug);
    if (!target) {
      throw new Error(
        `Invalid Workday boardSlug '${boardSlug}'. Expected '{tenant}.{wdCluster}/{site}' or myworkdayjobs.com URL.`,
      );
    }

    const { tenant, wdCluster, site } = target;
    const baseUrl = `https://${tenant}.${wdCluster}.myworkdayjobs.com`;
    const apiUrl = `${baseUrl}/wday/cxs/${tenant}/${site}/jobs`;

    const allPostings: WorkdayPosting[] = [];
    let total = Number.POSITIVE_INFINITY;

    for (let page = 0; page < MAX_PAGES; page++) {
      const offset = page * PAGE_SIZE;
      if (offset >= total) break;

      const bodyJson = JSON.stringify({
        appliedFacets: {},
        limit: PAGE_SIZE,
        offset,
        searchText: '',
      });

      const data = await this.postCxsJson(apiUrl, bodyJson, boardSlug);
      if (typeof data.total === 'number' && data.total >= 0) {
        total = data.total;
      }
      const batch = data.jobPostings ?? [];
      allPostings.push(...batch);

      if (batch.length < PAGE_SIZE) break;
    }

    return allPostings
      .filter((p) => Boolean(p.title && p.externalPath))
      .map((p) => ({
        sourceJobId: p.bulletFields?.[0]?.trim() || p.externalPath,
        boardSlug,
        companyName: tenant,
        jobTitle: p.title.trim(),
        locationText: (p.locationsText ?? '').trim(),
        departmentName: null,
        descriptionText: (p.bulletFields ?? []).filter(Boolean).join(' · '),
        applyUrl: `${baseUrl}/en-US/${site}${p.externalPath.startsWith('/') ? '' : '/'}${p.externalPath}`,
        postedAtUtc: this.parsePostedOn(p.postedOn),
        updatedAtUtc: null,
        compensationText: null,
      }));
  }

  private async postCxsJson(apiUrl: string, bodyJson: string, boardSlug: string): Promise<WorkdayJobsResponse> {
    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(SCOUT_CONFIG.httpTimeoutMs),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': SCOUT_CONFIG.userAgent,
        },
        body: bodyJson,
      });

      if (response.ok) {
        return (await response.json()) as WorkdayJobsResponse;
      }

      // Workday CDN often rate-limits Node/undici TLS fingerprints with 429/403 while native curl succeeds.
      if (response.status !== 429 && response.status !== 403) {
        throw new Error(`Workday CXS API ${response.status} for board '${boardSlug}'`);
      }
    } catch (err) {
      this.logger.debug(`Workday fetch fallback to curl for '${boardSlug}': ${(err as Error).message}`);
    }

    try {
      const { stdout } = await execFileAsync(
        'curl',
        [
          '-sS',
          '--fail-with-body',
          '--max-time',
          String(Math.ceil(SCOUT_CONFIG.httpTimeoutMs / 1000)),
          '-X',
          'POST',
          apiUrl,
          '-H',
          'Content-Type: application/json',
          '-H',
          'Accept: application/json',
          '-d',
          bodyJson,
        ],
        { maxBuffer: 8 * 1024 * 1024 },
      );
      return JSON.parse(stdout) as WorkdayJobsResponse;
    } catch (err) {
      this.logger.error(`Workday fetch failed for '${boardSlug}': ${(err as Error).message}`);
      throw err;
    }
  }

  private parseTarget(boardSlug: string): ParsedWorkdayTarget | null {
    const raw = boardSlug.trim();
    if (!raw) return null;

    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      try {
        const parsed = new URL(raw);
        const hostMatch = parsed.hostname.match(/^([^.]+)\.(wd\d+)\.myworkdayjobs\.com$/i);
        if (!hostMatch) return null;
        const segments = parsed.pathname.split('/').filter(Boolean);
        const filtered = segments.filter((s) => !/^[a-z]{2}(-[a-z]{2})?$/i.test(s));
        const site = filtered[0];
        if (!site) return null;
        return { tenant: hostMatch[1]!, wdCluster: hostMatch[2]!.toLowerCase(), site };
      } catch {
        return null;
      }
    }

    const slashMatch = raw.match(/^([^./]+)\.(wd\d+)\/([^/]+)$/i);
    if (slashMatch) {
      return {
        tenant: slashMatch[1]!,
        wdCluster: slashMatch[2]!.toLowerCase(),
        site: slashMatch[3]!,
      };
    }

    return null;
  }

  private parsePostedOn(postedOn?: string | null): Date | null {
    if (!postedOn) return null;
    const text = postedOn.trim().toLowerCase();
    const now = new Date();
    if (text.includes('today')) return now;
    if (text.includes('yesterday')) {
      return new Date(now.getTime() - 24 * 60 * 60 * 1000);
    }
    const daysMatch = text.match(/(\d+)\+?\s+days?\s+ago/);
    if (daysMatch) {
      const days = Number.parseInt(daysMatch[1]!, 10);
      if (Number.isFinite(days)) {
        return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
      }
    }
    return null;
  }
}
