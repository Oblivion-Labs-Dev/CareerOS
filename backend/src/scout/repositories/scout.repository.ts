import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { rename, writeFile } from 'fs/promises';
import { join } from 'path';
import { JobBoard } from '../models/job-board.model';
import { JobListing } from '../models/job-listing.model';
import { JobStatus } from '../enums/scout.enums';
import { SEEDED_JOB_BOARDS } from '../utils/scout-seed.util';

const SCOUT_DIR = join(process.cwd(), 'data');
const SCOUT_FILE = join(SCOUT_DIR, 'scout.json');

@Injectable()
export class ScoutRepository implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScoutRepository.name);
  private readonly boards = new Map<string, JobBoard>();
  private readonly listings = new Map<string, JobListing>();
  private readonly listingsBySource = new Map<string, JobListing>();

  // Debounced async persistence: a scout refresh calls saveListing() thousands of
  // times in a loop. Writing the whole file synchronously on each call blocks the
  // event loop and thrashes the disk (freezes the machine). Instead we coalesce
  // bursts of mutations into a single async atomic write.
  private writeTimer: NodeJS.Timeout | null = null;
  private writePending = false;
  private batchDepth = 0;
  private writing: Promise<void> = Promise.resolve();

  beginBatch(): void {
    this.batchDepth++;
  }

  async flushNow(): Promise<void> {
    await this.flush();
  }

  async endBatch(): Promise<void> {
    if (this.batchDepth > 0) this.batchDepth--;
    if (this.batchDepth === 0) {
      await this.flush();
    }
  }

  private sanitizeListing(listing: JobListing): JobListing {
    const rawDesc = listing.descriptionText ?? '';
    if (rawDesc.length <= 2500 && !/\s{2,}/.test(rawDesc)) {
      return listing;
    }
    return {
      ...listing,
      descriptionText: rawDesc.replace(/\s+/g, ' ').trim().slice(0, 2500),
    };
  }

  private boardKey(sourceSystem: string, boardSlug: string): string {
    return `${sourceSystem}:${boardSlug.toLowerCase().trim()}`;
  }

  onModuleInit(): void {
    // Seed boards first so they exist even on a fresh install
    const byKey = new Map<string, JobBoard>();
    for (const board of SEEDED_JOB_BOARDS) {
      const k = this.boardKey(board.sourceSystem, board.boardSlug);
      if (!byKey.has(k)) byKey.set(k, board);
    }
    this.loadFromDisk(byKey);
  }

  findAllBoards(): JobBoard[] {
    return [...this.boards.values()];
  }

  findBoardById(jobBoardId: string): JobBoard | null {
    return this.boards.get(jobBoardId) ?? null;
  }

  findActiveBoards(): JobBoard[] {
    return [...this.boards.values()].filter((b) => b.isActive);
  }

  saveBoard(board: JobBoard): JobBoard {
    const k = this.boardKey(board.sourceSystem, board.boardSlug);
    for (const [existingId, existing] of this.boards) {
      if (existingId !== board.jobBoardId && this.boardKey(existing.sourceSystem, existing.boardSlug) === k) {
        this.boards.delete(existingId);
      }
    }
    this.boards.set(board.jobBoardId, board);
    this.persistToDisk();
    return board;
  }

  findListingBySourceKey(sourceSystem: string, sourceJobId: string): JobListing | null {
    return this.listingsBySource.get(`${sourceSystem}:${sourceJobId}`) ?? null;
  }

  findListingById(jobListingId: string): JobListing | null {
    return this.listings.get(jobListingId) ?? null;
  }

  saveListing(listing: JobListing): JobListing {
    const clean = this.sanitizeListing(listing);
    this.listings.set(clean.jobListingId, clean);
    this.listingsBySource.set(`${clean.sourceSystem}:${clean.sourceJobId}`, clean);
    this.persistToDisk();
    return clean;
  }

  findListingsByBoardSlug(boardSlug: string): JobListing[] {
    return [...this.listings.values()].filter((l) => l.boardSlug === boardSlug);
  }

  findOpenListings(boardSlug?: string): JobListing[] {
    return [...this.listings.values()].filter(
      (l) => l.jobStatus === JobStatus.Open && (!boardSlug || l.boardSlug === boardSlug),
    );
  }

  deleteListing(jobListingId: string): boolean {
    const listing = this.listings.get(jobListingId);
    if (!listing) return false;
    this.listings.delete(jobListingId);
    this.listingsBySource.delete(`${listing.sourceSystem}:${listing.sourceJobId}`);
    this.persistToDisk();
    return true;
  }

  clearAllListings(): void {
    this.listings.clear();
    this.listingsBySource.clear();
    for (const [id, board] of this.boards) {
      this.boards.set(id, { ...board, lastRefreshedAtUtc: null });
    }
    this.persistToDisk();
  }

  // ── Persistence ───────────────────────────────────────────────────────────

  private loadFromDisk(seededByKey: Map<string, JobBoard>): void {
    try {
      for (const b of seededByKey.values()) {
        this.boards.set(b.jobBoardId, b);
      }
      if (!existsSync(SCOUT_FILE)) {
        this.logger.log('No scout file found — starting fresh');
        return;
      }
      const raw = readFileSync(SCOUT_FILE, 'utf8');
      const data = JSON.parse(raw) as { boards: JobBoard[]; listings: JobListing[] };
      const diskBoards = data.boards ?? [];

      const mergedByKey = new Map<string, JobBoard>(seededByKey);
      for (const diskBoard of diskBoards) {
        const k = this.boardKey(diskBoard.sourceSystem, diskBoard.boardSlug);
        const cur = mergedByKey.get(k);
        if (!cur) {
          if (diskBoard.jobBoardId.endsWith('_seed')) continue;
          mergedByKey.set(k, diskBoard);
          continue;
        }
        const curTime = cur.lastRefreshedAtUtc ? new Date(cur.lastRefreshedAtUtc).getTime() : -1;
        const diskTime = diskBoard.lastRefreshedAtUtc ? new Date(diskBoard.lastRefreshedAtUtc).getTime() : -1;
        if (diskTime > curTime || (diskTime === curTime && cur.jobBoardId.endsWith('_seed') && !diskBoard.jobBoardId.endsWith('_seed'))) {
          mergedByKey.set(k, diskBoard);
        }
      }

      this.boards.clear();
      for (const b of mergedByKey.values()) {
        this.boards.set(b.jobBoardId, b);
      }

      const staleClosedCutoff = Date.now() - 7 * 86_400_000;
      let prunedClosed = 0;
      (data.listings ?? []).forEach((l) => {
        if (l.jobStatus === JobStatus.Closed) {
          const seenAt = l.lastSeenAtUtc ? new Date(l.lastSeenAtUtc).getTime() : 0;
          if (!seenAt || seenAt < staleClosedCutoff) {
            prunedClosed++;
            return;
          }
        }
        const clean = this.sanitizeListing(l);
        this.listings.set(clean.jobListingId, clean);
        this.listingsBySource.set(`${clean.sourceSystem}:${clean.sourceJobId}`, clean);
      });

      const dropped = Math.max(0, diskBoards.length - this.boards.size);
      if (dropped > 0 || prunedClosed > 0) {
        this.logger.log(
          `Scout cleanup on load: deduplicated ${dropped} boards (${this.boards.size} unique), pruned ${prunedClosed} stale closed listings`,
        );
        this.persistToDisk();
      }

      this.logger.log(
        `Scout loaded from disk: ${this.boards.size} boards, ${this.listings.size} listings`,
      );
    } catch (err) {
      this.logger.warn(`Failed to load scout from disk: ${(err as Error).message}`);
    }
  }

  private persistToDisk(): void {
    this.writePending = true;
    if (this.batchDepth > 0) return;
    if (this.writeTimer) return;
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      void this.flush();
    }, 5000);
  }

  private async flush(): Promise<void> {
    await this.writing;
    if (!this.writePending) return;
    this.writePending = false;
    this.writing = (async () => {
      try {
        mkdirSync(SCOUT_DIR, { recursive: true });
        const data = {
          boards: Array.from(this.boards.values()),
          listings: Array.from(this.listings.values()),
        };
        const tmp = `${SCOUT_FILE}.tmp`;
        await writeFile(tmp, JSON.stringify(data), 'utf8');
        await rename(tmp, SCOUT_FILE);
      } catch (err) {
        this.writePending = true;
        this.logger.warn(`Failed to persist scout to disk: ${(err as Error).message}`);
      }
    })();
    await this.writing;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    await this.writing;
    await this.flush();
  }
}
