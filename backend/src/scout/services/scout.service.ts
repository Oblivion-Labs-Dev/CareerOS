import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SCOUT_CONFIG } from '../config/scout.config';
import { JobBoardSource, JobStatus } from '../enums/scout.enums';
import { AddJobBoardInput } from '../interfaces/add-job-board.interface';
import { JobBoard } from '../models/job-board.model';
import { JobListing } from '../models/job-listing.model';
import { ScoutRepository } from '../repositories/scout.repository';
import { generateJobBoardId, generateJobListingId } from '../utils/scout-id.util';
import { computeContentHash } from '../utils/content-hash.util';
import { IJobBoardConnector } from '../connectors/connector.interface';
import { GreenhouseConnector } from '../connectors/greenhouse/greenhouse.connector';
import { LeverConnector } from '../connectors/lever/lever.connector';
import { AshbyConnector } from '../connectors/ashby/ashby.connector';
import { SmartRecruitersConnector } from '../connectors/smartrecruiters/smartrecruiters.connector';
import { WorkableConnector } from '../connectors/workable/workable.connector';
import { RecruiteeConnector } from '../connectors/recruitee/recruitee.connector';
import { PinpointConnector } from '../connectors/pinpoint/pinpoint.connector';
import { BreezyConnector } from '../connectors/breezy/breezy.connector';
import { WorkdayConnector } from '../connectors/workday/workday.connector';
import { IcimsConnector } from '../connectors/icims/icims.connector';
import { JobviteConnector } from '../connectors/jobvite/jobvite.connector';
import { JazzHRConnector } from '../connectors/jazzhr/jazzhr.connector';
import { IndeedConnector } from '../connectors/indeed/indeed.connector';
import { RipplingConnector } from '../connectors/rippling/rippling.connector';
import { BambooHRConnector } from '../connectors/bamboohr/bamboohr.connector';
import { GemConnector } from '../connectors/gem/gem.connector';
import { TeamtailorConnector } from '../connectors/teamtailor/teamtailor.connector';
import { PersonioConnector } from '../connectors/personio/personio.connector';
import { SimplifyJobsConnector } from '../connectors/simplifyjobs/simplifyjobs.connector';
import { OracleHcmConnector } from '../connectors/oraclehcm/oraclehcm.connector';
import { EightfoldConnector } from '../connectors/eightfold/eightfold.connector';
import {
  JobListingDiscoveredEvent,
  JobListingUpdatedEvent,
  JobListingClosedEvent,
  SCOUT_EVENTS,
} from '@lunova/events';

export interface RefreshBoardResult {
  jobBoardId: string;
  boardSlug: string;
  discovered: number;
  updated: number;
  closed: number;
  durationMs: number;
}

export interface RefreshAllBoardsResult {
  boardsProcessed: number;
  boardsFailed: number;
  totalDiscovered: number;
  totalUpdated: number;
  totalClosed: number;
  durationMs: number;
  errors: Array<{ jobBoardId: string; boardSlug: string; message: string }>;
}

@Injectable()
export class ScoutService {
  private readonly logger = new Logger(ScoutService.name);
  private refreshingAllCount = 0;
  private refreshProgress: { boardsTotal: number; boardsCompleted: number; totalDiscovered: number } | null = null;

  get isRefreshingAll(): boolean {
    return this.refreshingAllCount > 0;
  }

  getRefreshProgress(): { boardsTotal: number; boardsCompleted: number; totalDiscovered: number } | null {
    return this.refreshProgress ? { ...this.refreshProgress } : null;
  }
  private readonly connectors = new Map<JobBoardSource, IJobBoardConnector>();

  constructor(
    private readonly scoutRepository: ScoutRepository,
    private readonly greenhouseConnector: GreenhouseConnector,
    private readonly leverConnector: LeverConnector,
    private readonly ashbyConnector: AshbyConnector,
    private readonly smartRecruitersConnector: SmartRecruitersConnector,
    private readonly workableConnector: WorkableConnector,
    private readonly recruiteeConnector: RecruiteeConnector,
    private readonly pinpointConnector: PinpointConnector,
    private readonly breezyConnector: BreezyConnector,
    private readonly workdayConnector: WorkdayConnector,
    private readonly icimsConnector: IcimsConnector,
    private readonly jobviteConnector: JobviteConnector,
    private readonly jazzHRConnector: JazzHRConnector,
    private readonly indeedConnector: IndeedConnector,
    private readonly ripplingConnector: RipplingConnector,
    private readonly bambooHRConnector: BambooHRConnector,
    private readonly gemConnector: GemConnector,
    private readonly teamtailorConnector: TeamtailorConnector,
    private readonly personioConnector: PersonioConnector,
    private readonly simplifyJobsConnector: SimplifyJobsConnector,
    private readonly oracleHcmConnector: OracleHcmConnector,
    private readonly eightfoldConnector: EightfoldConnector,
    private readonly eventEmitter: EventEmitter2,
  ) {
    this.connectors.set(JobBoardSource.Greenhouse, this.greenhouseConnector);
    this.connectors.set(JobBoardSource.Lever, this.leverConnector);
    this.connectors.set(JobBoardSource.Ashby, this.ashbyConnector);
    this.connectors.set(JobBoardSource.SmartRecruiters, this.smartRecruitersConnector);
    this.connectors.set(JobBoardSource.Workable, this.workableConnector);
    this.connectors.set(JobBoardSource.Recruitee, this.recruiteeConnector);
    this.connectors.set(JobBoardSource.Pinpoint, this.pinpointConnector);
    this.connectors.set(JobBoardSource.Breezy, this.breezyConnector);
    this.connectors.set(JobBoardSource.Workday, this.workdayConnector);
    this.connectors.set(JobBoardSource.Icims, this.icimsConnector);
    this.connectors.set(JobBoardSource.Jobvite, this.jobviteConnector);
    this.connectors.set(JobBoardSource.JazzHR, this.jazzHRConnector);
    this.connectors.set(JobBoardSource.Indeed, this.indeedConnector);
    this.connectors.set(JobBoardSource.Rippling, this.ripplingConnector);
    this.connectors.set(JobBoardSource.BambooHR, this.bambooHRConnector);
    this.connectors.set(JobBoardSource.Gem, this.gemConnector);
    this.connectors.set(JobBoardSource.Teamtailor, this.teamtailorConnector);
    this.connectors.set(JobBoardSource.Personio, this.personioConnector);
    this.connectors.set(JobBoardSource.SimplifyJobs, this.simplifyJobsConnector);
    this.connectors.set(JobBoardSource.OracleHcm, this.oracleHcmConnector);
    this.connectors.set(JobBoardSource.Eightfold, this.eightfoldConnector);
  }

  addBoard(input: AddJobBoardInput): JobBoard {
    const board: JobBoard = {
      ...input,
      jobBoardId: generateJobBoardId(),
      isActive: true,
      addedAtUtc: new Date(),
      lastRefreshedAtUtc: null,
    };
    return this.scoutRepository.saveBoard(board);
  }

  listBoards(): JobBoard[] {
    return this.scoutRepository.findAllBoards();
  }

  async refreshBoard(jobBoardId: string): Promise<RefreshBoardResult> {
    const board = this.scoutRepository.findBoardById(jobBoardId);
    if (!board) throw new NotFoundException(`JobBoard ${jobBoardId} not found`);

    const connector = this.connectors.get(board.sourceSystem);
    if (!connector) throw new Error(`No connector registered for source system '${board.sourceSystem}'`);

    const startMs = Date.now();
    const fetched = await connector.fetchListings(board.boardSlug);
    const now = new Date();

    let discovered = 0;
    let updated = 0;
    const seenSourceJobIds = new Set<string>();

    const isMultiCompanyFeed =
      board.sourceSystem === JobBoardSource.Indeed ||
      board.sourceSystem === JobBoardSource.SimplifyJobs;

    for (const normalized of fetched) {
      seenSourceJobIds.add(normalized.sourceJobId);
      const companyName = isMultiCompanyFeed
        ? (normalized.companyName || board.companyName || board.boardSlug)
        : (board.companyName ?? normalized.companyName);

      const contentHash = computeContentHash({
        jobTitle: normalized.jobTitle,
        locationText: normalized.locationText,
        descriptionText: normalized.descriptionText,
        applyUrl: normalized.applyUrl,
      });

      const existing = this.scoutRepository.findListingBySourceKey(board.sourceSystem, normalized.sourceJobId);

      if (!existing) {
        const listing: JobListing = {
          jobListingId: generateJobListingId(),
          sourceSystem: board.sourceSystem,
          sourceJobId: normalized.sourceJobId,
          boardSlug: normalized.boardSlug,
          companyName,
          jobTitle: normalized.jobTitle,
          locationText: normalized.locationText,
          departmentName: normalized.departmentName,
          descriptionText: normalized.descriptionText,
          applyUrl: normalized.applyUrl,
          postedAtUtc: normalized.postedAtUtc,
          updatedAtUtc: normalized.updatedAtUtc,
          compensationText: normalized.compensationText,
          contentHash,
          firstSeenAtUtc: now,
          lastSeenAtUtc: now,
          jobStatus: JobStatus.Open,
        };
        this.scoutRepository.saveListing(listing);
        this.eventEmitter.emit(SCOUT_EVENTS.JOB_DISCOVERED, {
          jobListingId: listing.jobListingId,
          jobTitle: listing.jobTitle,
          companyName: listing.companyName,
          jobBoardSource: listing.sourceSystem,
          occurredAtUtc: now,
        } satisfies JobListingDiscoveredEvent);
        discovered++;
      } else if (existing.contentHash !== contentHash) {
        const refreshed: JobListing = {
          jobListingId: existing.jobListingId,
          sourceSystem: existing.sourceSystem,
          sourceJobId: normalized.sourceJobId,
          boardSlug: normalized.boardSlug,
          companyName,
          jobTitle: normalized.jobTitle,
          locationText: normalized.locationText,
          departmentName: normalized.departmentName,
          descriptionText: normalized.descriptionText,
          applyUrl: normalized.applyUrl,
          postedAtUtc: normalized.postedAtUtc,
          updatedAtUtc: normalized.updatedAtUtc,
          compensationText: normalized.compensationText,
          contentHash,
          firstSeenAtUtc: existing.firstSeenAtUtc,
          lastSeenAtUtc: now,
          jobStatus: JobStatus.Open,
        };
        this.scoutRepository.saveListing(refreshed);
        this.eventEmitter.emit(SCOUT_EVENTS.JOB_UPDATED, {
          jobListingId: existing.jobListingId,
          jobTitle: refreshed.jobTitle,
          companyName: refreshed.companyName,
          previousContentHash: existing.contentHash,
          newContentHash: contentHash,
          occurredAtUtc: now,
        } satisfies JobListingUpdatedEvent);
        updated++;
      } else {
        this.scoutRepository.saveListing({ ...existing, lastSeenAtUtc: now });
      }
    }

    const allBoardListings = this.scoutRepository
      .findListingsByBoardSlug(board.boardSlug)
      .filter((l) => l.sourceSystem === board.sourceSystem);
    let closed = 0;
    for (const listing of allBoardListings) {
      if (listing.jobStatus === JobStatus.Open && !seenSourceJobIds.has(listing.sourceJobId)) {
        this.scoutRepository.saveListing({ ...listing, jobStatus: JobStatus.Closed, lastSeenAtUtc: now });
        this.eventEmitter.emit(SCOUT_EVENTS.JOB_CLOSED, {
          jobListingId: listing.jobListingId,
          jobTitle: listing.jobTitle,
          companyName: listing.companyName,
          occurredAtUtc: now,
        } satisfies JobListingClosedEvent);
        closed++;
      }
    }

    this.scoutRepository.saveBoard({ ...board, lastRefreshedAtUtc: now });

    return {
      jobBoardId: board.jobBoardId,
      boardSlug: board.boardSlug,
      discovered,
      updated,
      closed,
      durationMs: Date.now() - startMs,
    };
  }

  async refreshAllBoards(): Promise<RefreshAllBoardsResult> {
    const activeBoards = this.scoutRepository.findActiveBoards();
    const startMs = Date.now();
    let boardsProcessed = 0;
    let boardsFailed = 0;
    let totalDiscovered = 0;
    let totalUpdated = 0;
    let totalClosed = 0;
    const errors: RefreshAllBoardsResult['errors'] = [];

    // Group by sourceSystem and round-robin interleave so concurrent workers hit different ATS hosts.
    const bySource = new Map<JobBoardSource, JobBoard[]>();
    for (const board of activeBoards) {
      const list = bySource.get(board.sourceSystem);
      if (list) list.push(board);
      else bySource.set(board.sourceSystem, [board]);
    }
    const orderedBoards: JobBoard[] = [];
    const groups = [...bySource.values()];
    const maxLen = groups.length ? Math.max(...groups.map((g) => g.length)) : 0;
    for (let i = 0; i < maxLen; i++) {
      for (const group of groups) {
        if (group[i]) orderedBoards.push(group[i]!);
      }
    }

    const CONCURRENCY = 8;
    let nextIdx = 0;
    let completed = 0;

    this.refreshingAllCount++;
    this.refreshProgress = { boardsTotal: orderedBoards.length, boardsCompleted: 0, totalDiscovered: 0 };
    this.scoutRepository.beginBatch();
    try {
      const worker = async () => {
        while (true) {
          const i = nextIdx++;
          if (i >= orderedBoards.length) break;
          const board = orderedBoards[i]!;
          try {
            const result = await this.refreshBoard(board.jobBoardId);
            boardsProcessed++;
            totalDiscovered += result.discovered;
            totalUpdated += result.updated;
            totalClosed += result.closed;
          } catch (err) {
            boardsFailed++;
            errors.push({
              jobBoardId: board.jobBoardId,
              boardSlug: board.boardSlug,
              message: (err as Error).message,
            });
            this.logger.error(`Failed to refresh board '${board.boardSlug}': ${(err as Error).message}`);
          }

          completed++;
          if (this.refreshProgress) {
            this.refreshProgress.boardsCompleted = completed;
            this.refreshProgress.totalDiscovered = totalDiscovered;
          }
          if (completed % 50 === 0) {
            await this.scoutRepository.flushNow();
          }
          await new Promise<void>((resolve) => setTimeout(resolve, 100));
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, Math.max(1, orderedBoards.length)) }, () => worker()),
      );
    } finally {
      await this.scoutRepository.endBatch();
      this.refreshingAllCount = Math.max(0, this.refreshingAllCount - 1);
      if (this.refreshingAllCount === 0) {
        this.refreshProgress = null;
      }
    }

    return {
      boardsProcessed,
      boardsFailed,
      totalDiscovered,
      totalUpdated,
      totalClosed,
      durationMs: Date.now() - startMs,
      errors,
    };
  }

  clearAllListings(): void {
    this.scoutRepository.clearAllListings();
  }

  deleteListing(jobListingId: string): void {
    const removed = this.scoutRepository.deleteListing(jobListingId);
    if (!removed) throw new NotFoundException(`JobListing ${jobListingId} not found`);
  }

  getJobById(jobListingId: string): JobListing {
    const listing = this.scoutRepository.findListingById(jobListingId);
    if (!listing) throw new NotFoundException(`JobListing ${jobListingId} not found`);
    return listing;
  }

  listOpenJobs(boardSlug?: string): JobListing[] {
    return this.scoutRepository.findOpenListings(boardSlug);
  }
}
