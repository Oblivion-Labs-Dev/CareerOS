import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { JobBoard } from '../models/job-board.model';
import { FreshnessState, JobListing } from '../models/job-listing.model';
import { JobBoardSource, JobStatus } from '../enums/scout.enums';
import { SEEDED_JOB_BOARDS } from '../utils/scout-seed.util';
import {
  canonicalizeUrl,
  computeCrossSourceKey,
  computeFuzzySignature,
  computeJobFingerprint,
} from '../utils/dedup.util';

interface BoardRow {
  job_board_id: string;
  source_system: string;
  board_slug: string;
  company_name: string | null;
  is_active: number;
  added_at: string;
  last_refreshed_at: string | null;
  consecutive_failures: number;
}

interface ListingRow {
  job_listing_id: string;
  source_system: string;
  source_job_id: string;
  board_slug: string;
  company_name: string;
  job_title: string;
  location_text: string;
  department_name: string | null;
  description_text: string;
  apply_url: string;
  canonical_url: string;
  fingerprint: string;
  fuzzy_signature: string;
  cross_source_key: string;
  posted_at: string | null;
  updated_at: string | null;
  compensation_text: string | null;
  content_hash: string;
  first_seen_at: string;
  last_seen_at: string;
  job_status: string;
  freshness_state: string;
  missing_sync_count: number;
  merged_sources_json: string;
}

export interface ListOpenJobsQuery {
  boardSlug?: string;
  search?: string;
  limit?: number;
  offset?: number;
  includeDescription?: boolean;
}

function mapBoard(row: BoardRow): JobBoard {
  return {
    jobBoardId: row.job_board_id,
    sourceSystem: row.source_system as JobBoardSource,
    boardSlug: row.board_slug,
    companyName: row.company_name,
    isActive: Boolean(row.is_active),
    addedAtUtc: new Date(row.added_at),
    lastRefreshedAtUtc: row.last_refreshed_at ? new Date(row.last_refreshed_at) : null,
    consecutiveFailures: row.consecutive_failures ?? 0,
  };
}

function mapListing(row: ListingRow, includeDescription = true): JobListing {
  return {
    jobListingId: row.job_listing_id,
    sourceSystem: row.source_system as JobBoardSource,
    sourceJobId: row.source_job_id,
    boardSlug: row.board_slug,
    companyName: row.company_name,
    jobTitle: row.job_title,
    locationText: row.location_text,
    departmentName: row.department_name,
    descriptionText: includeDescription ? row.description_text : '',
    applyUrl: row.apply_url,
    canonicalUrl: row.canonical_url,
    fingerprint: row.fingerprint,
    fuzzySignature: row.fuzzy_signature,
    crossSourceKey: row.cross_source_key,
    postedAtUtc: row.posted_at ? new Date(row.posted_at) : null,
    updatedAtUtc: row.updated_at ? new Date(row.updated_at) : null,
    compensationText: row.compensation_text,
    contentHash: row.content_hash,
    firstSeenAtUtc: new Date(row.first_seen_at),
    lastSeenAtUtc: new Date(row.last_seen_at),
    jobStatus: row.job_status as JobStatus,
    freshnessState: (row.freshness_state || 'ACTIVE') as FreshnessState,
    missingSyncCount: row.missing_sync_count ?? 0,
    mergedSources: JSON.parse(row.merged_sources_json || '[]') as string[],
  };
}

@Injectable()
export class ScoutRepository implements OnModuleInit {
  private readonly logger = new Logger(ScoutRepository.name);

  constructor(private readonly dbService: DatabaseService) {}

  onModuleInit(): void {
    this.seedBoardsIfNeeded();
  }

  private seedBoardsIfNeeded(): void {
    const existingCount = (
      this.dbService.db.prepare('SELECT COUNT(*) as cnt FROM job_boards').get() as { cnt: number }
    ).cnt;
    if (existingCount > 0) return;

    this.dbService.transaction(() => {
      const stmt = this.dbService.db.prepare(
        `INSERT OR IGNORE INTO job_boards (
           job_board_id, source_system, board_slug, company_name, is_active, added_at, last_refreshed_at, consecutive_failures
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
      );
      for (const b of SEEDED_JOB_BOARDS) {
        stmt.run(
          b.jobBoardId,
          b.sourceSystem,
          b.boardSlug.toLowerCase().trim(),
          b.companyName,
          b.isActive ? 1 : 0,
          b.addedAtUtc.toISOString(),
          b.lastRefreshedAtUtc ? b.lastRefreshedAtUtc.toISOString() : null,
        );
      }
    });
    this.logger.log(`Seeded ${SEEDED_JOB_BOARDS.length} public ATS job boards into SQLite`);
  }

  findAllBoards(): JobBoard[] {
    const rows = this.dbService.db
      .prepare('SELECT * FROM job_boards ORDER BY company_name ASC, board_slug ASC')
      .all() as unknown as BoardRow[];
    return rows.map(mapBoard);
  }

  findBoardById(jobBoardId: string): JobBoard | null {
    const row = this.dbService.db
      .prepare('SELECT * FROM job_boards WHERE job_board_id = ?')
      .get(jobBoardId) as unknown as BoardRow | undefined;
    return row ? mapBoard(row) : null;
  }

  findActiveBoards(): JobBoard[] {
    const rows = this.dbService.db
      .prepare('SELECT * FROM job_boards WHERE is_active = 1 ORDER BY company_name ASC')
      .all() as unknown as BoardRow[];
    return rows.map(mapBoard);
  }

  saveBoard(board: JobBoard): JobBoard {
    const slug = board.boardSlug.toLowerCase().trim();
    this.dbService.db
      .prepare(
        `INSERT INTO job_boards (
           job_board_id, source_system, board_slug, company_name, is_active, added_at, last_refreshed_at, consecutive_failures
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(source_system, board_slug) DO UPDATE SET
           company_name = excluded.company_name,
           is_active = excluded.is_active,
           last_refreshed_at = excluded.last_refreshed_at,
           consecutive_failures = excluded.consecutive_failures`,
      )
      .run(
        board.jobBoardId,
        board.sourceSystem,
        slug,
        board.companyName,
        board.isActive ? 1 : 0,
        board.addedAtUtc.toISOString(),
        board.lastRefreshedAtUtc ? board.lastRefreshedAtUtc.toISOString() : null,
        board.consecutiveFailures ?? 0,
      );
    return { ...board, boardSlug: slug };
  }

  findListingBySourceKey(sourceSystem: string, sourceJobId: string): JobListing | null {
    const row = this.dbService.db
      .prepare('SELECT * FROM job_listings WHERE source_system = ? AND source_job_id = ?')
      .get(sourceSystem, sourceJobId) as unknown as ListingRow | undefined;
    return row ? mapListing(row) : null;
  }

  findListingById(jobListingId: string): JobListing | null {
    const row = this.dbService.db
      .prepare('SELECT * FROM job_listings WHERE job_listing_id = ?')
      .get(jobListingId) as unknown as ListingRow | undefined;
    return row ? mapListing(row) : null;
  }

  findDedupMatch(input: {
    canonicalUrl: string;
    fingerprint: string;
    fuzzySignature: string;
    crossSourceKey: string;
  }): JobListing | null {
    const row = this.dbService.db
      .prepare(
        `SELECT * FROM job_listings
         WHERE canonical_url = ?
            OR fingerprint = ?
            OR fuzzy_signature = ?
            OR cross_source_key = ?
         LIMIT 1`,
      )
      .get(
        input.canonicalUrl,
        input.fingerprint,
        input.fuzzySignature,
        input.crossSourceKey,
      ) as unknown as ListingRow | undefined;
    return row ? mapListing(row) : null;
  }

  saveListing(listing: JobListing): JobListing {
    const canonicalUrl = listing.canonicalUrl || canonicalizeUrl(listing.applyUrl);
    const fingerprint =
      listing.fingerprint ||
      computeJobFingerprint({
        companyName: listing.companyName,
        jobTitle: listing.jobTitle,
        locationText: listing.locationText,
        applyUrl: listing.applyUrl,
      });
    const fuzzySignature =
      listing.fuzzySignature ||
      computeFuzzySignature({
        companyName: listing.companyName,
        jobTitle: listing.jobTitle,
        locationText: listing.locationText,
        descriptionText: listing.descriptionText,
      });
    const crossSourceKey =
      listing.crossSourceKey ||
      computeCrossSourceKey({
        companyName: listing.companyName,
        jobTitle: listing.jobTitle,
      });

    this.dbService.db
      .prepare(
        `INSERT INTO job_listings (
           job_listing_id, source_system, source_job_id, board_slug, company_name, job_title,
           location_text, department_name, description_text, apply_url, canonical_url,
           fingerprint, fuzzy_signature, cross_source_key, posted_at, updated_at,
           compensation_text, content_hash, first_seen_at, last_seen_at, job_status,
           freshness_state, missing_sync_count, merged_sources_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(job_listing_id) DO UPDATE SET
           source_system = excluded.source_system,
           source_job_id = excluded.source_job_id,
           board_slug = excluded.board_slug,
           company_name = excluded.company_name,
           job_title = excluded.job_title,
           location_text = excluded.location_text,
           department_name = excluded.department_name,
           description_text = excluded.description_text,
           apply_url = excluded.apply_url,
           canonical_url = excluded.canonical_url,
           fingerprint = excluded.fingerprint,
           fuzzy_signature = excluded.fuzzy_signature,
           cross_source_key = excluded.cross_source_key,
           posted_at = excluded.posted_at,
           updated_at = excluded.updated_at,
           compensation_text = excluded.compensation_text,
           content_hash = excluded.content_hash,
           last_seen_at = excluded.last_seen_at,
           job_status = excluded.job_status,
           freshness_state = excluded.freshness_state,
           missing_sync_count = excluded.missing_sync_count,
           merged_sources_json = excluded.merged_sources_json`,
      )
      .run(
        listing.jobListingId,
        listing.sourceSystem,
        listing.sourceJobId,
        listing.boardSlug,
        listing.companyName,
        listing.jobTitle,
        listing.locationText,
        listing.departmentName,
        listing.descriptionText,
        listing.applyUrl,
        canonicalUrl,
        fingerprint,
        fuzzySignature,
        crossSourceKey,
        listing.postedAtUtc ? listing.postedAtUtc.toISOString() : null,
        listing.updatedAtUtc ? listing.updatedAtUtc.toISOString() : null,
        listing.compensationText,
        listing.contentHash,
        listing.firstSeenAtUtc.toISOString(),
        listing.lastSeenAtUtc.toISOString(),
        listing.jobStatus,
        listing.freshnessState ?? 'ACTIVE',
        listing.missingSyncCount ?? 0,
        JSON.stringify(listing.mergedSources ?? [listing.sourceSystem]),
      );

    return {
      ...listing,
      canonicalUrl,
      fingerprint,
      fuzzySignature,
      crossSourceKey,
    };
  }

  findListingsByBoardSlug(boardSlug: string): JobListing[] {
    const rows = this.dbService.db
      .prepare('SELECT * FROM job_listings WHERE board_slug = ?')
      .all(boardSlug) as unknown as ListingRow[];
    return rows.map((r) => mapListing(r));
  }

  findOpenListings(boardSlug?: string, options?: ListOpenJobsQuery): JobListing[] {
    const clauses = ['job_status = ?'];
    const params: Array<string | number> = [JobStatus.Open];

    const effectiveBoard = options?.boardSlug ?? boardSlug;
    if (effectiveBoard) {
      clauses.push('board_slug = ?');
      params.push(effectiveBoard);
    }

    if (options?.search?.trim()) {
      const like = `%${options.search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(job_title) LIKE ? OR LOWER(company_name) LIKE ? OR LOWER(location_text) LIKE ?)');
      params.push(like, like, like);
    }

    const includeDesc = options?.includeDescription ?? true;
    const cols = includeDesc
      ? '*'
      : `job_listing_id, source_system, source_job_id, board_slug, company_name, job_title,
         location_text, department_name, '' as description_text, apply_url, canonical_url,
         fingerprint, fuzzy_signature, cross_source_key, posted_at, updated_at,
         compensation_text, content_hash, first_seen_at, last_seen_at, job_status,
         freshness_state, missing_sync_count, merged_sources_json`;

    let sql = `SELECT ${cols} FROM job_listings WHERE ${clauses.join(' AND ')} ORDER BY last_seen_at DESC`;
    if (options?.limit && options.limit > 0) {
      sql += ' LIMIT ? OFFSET ?';
      params.push(options.limit, Math.max(0, options.offset ?? 0));
    }

    const rows = this.dbService.db.prepare(sql).all(...params) as unknown as ListingRow[];
    return rows.map((r) => mapListing(r, includeDesc));
  }

  deleteListing(jobListingId: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM job_listings WHERE job_listing_id = ?')
      .run(jobListingId);
    return Number(res.changes) > 0;
  }

  clearAllListings(): void {
    this.dbService.transaction(() => {
      this.dbService.db.prepare('DELETE FROM job_listings').run();
      this.dbService.db.prepare('UPDATE job_boards SET last_refreshed_at = NULL, consecutive_failures = 0').run();
    });
  }
}
