import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { SCOUT_CONFIG } from '../config/scout.config';
import { JobBoardSource, JobStatus } from '../enums/scout.enums';
import { AddJobBoardInput } from '../interfaces/add-job-board.interface';
import { JobBoard } from '../models/job-board.model';
import { JobListing } from '../models/job-listing.model';
import { ListOpenJobsQuery, ScoutRepository } from '../repositories/scout.repository';
import { generateJobBoardId, generateJobListingId } from '../utils/scout-id.util';
import { computeContentHash } from '../utils/content-hash.util';
import {
  canonicalizeUrl,
  computeCrossSourceKey,
  computeFuzzySignature,
  computeJobFingerprint,
  getSourceQualityRank,
  locationsCompatible,
} from '../utils/dedup.util';
import { LevelsFyiPayResult, LevelsFyiService } from './levels-fyi.service';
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
import {
  JobListingDiscoveredEvent,
  JobListingUpdatedEvent,
  JobListingClosedEvent,
  SCOUT_EVENTS,
} from '@zapply/events';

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

const MISSING_SYNCS_BEFORE_CLOSED = 3;

@Injectable()
export class ScoutService {
  private readonly logger = new Logger(ScoutService.name);
  private readonly connectors = new Map<JobBoardSource, IJobBoardConnector>();

  constructor(
    private readonly scoutRepository: ScoutRepository,
    private readonly levelsFyiService: LevelsFyiService,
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
  }

  addBoard(input: AddJobBoardInput): JobBoard {
    const board: JobBoard = {
      ...input,
      jobBoardId: generateJobBoardId(),
      isActive: true,
      addedAtUtc: new Date(),
      lastRefreshedAtUtc: null,
      consecutiveFailures: 0,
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
    let fetched;
    try {
      fetched = await connector.fetchListings(board.boardSlug);
    } catch (err) {
      // Provider error must NEVER close existing open jobs
      this.scoutRepository.saveBoard({
        ...board,
        consecutiveFailures: (board.consecutiveFailures ?? 0) + 1,
      });
      throw err;
    }

    const now = new Date();
    let discovered = 0;
    let updated = 0;
    const seenSourceJobIds = new Set<string>();

    for (const normalized of fetched) {
      seenSourceJobIds.add(normalized.sourceJobId);
      const companyName = board.companyName ?? normalized.companyName;

      const contentHash = computeContentHash({
        jobTitle: normalized.jobTitle,
        locationText: normalized.locationText,
        descriptionText: normalized.descriptionText,
        applyUrl: normalized.applyUrl,
      });

      const canonicalUrl = canonicalizeUrl(normalized.applyUrl);
      const fingerprint = computeJobFingerprint({
        companyName,
        jobTitle: normalized.jobTitle,
        locationText: normalized.locationText,
        applyUrl: normalized.applyUrl,
      });
      const fuzzySignature = computeFuzzySignature({
        companyName,
        jobTitle: normalized.jobTitle,
        locationText: normalized.locationText,
        descriptionText: normalized.descriptionText,
      });
      const crossSourceKey = computeCrossSourceKey({
        companyName,
        jobTitle: normalized.jobTitle,
      });

      let existing = this.scoutRepository.findListingBySourceKey(board.sourceSystem, normalized.sourceJobId);

      // 3-tier cross-source deduplication before inserting a brand-new listing
      if (!existing) {
        const candidate = this.scoutRepository.findDedupMatch({
          canonicalUrl,
          fingerprint,
          fuzzySignature,
          crossSourceKey,
        });
        if (
          candidate &&
          (candidate.canonicalUrl === canonicalUrl ||
            candidate.fingerprint === fingerprint ||
            candidate.fuzzySignature === fuzzySignature ||
            (candidate.sourceSystem !== board.sourceSystem &&
              locationsCompatible(candidate.locationText, normalized.locationText)))
        ) {
          const incomingBetter =
            getSourceQualityRank(board.sourceSystem) > getSourceQualityRank(candidate.sourceSystem);
          const mergedSources = Array.from(
            new Set([...(candidate.mergedSources ?? [candidate.sourceSystem]), board.sourceSystem]),
          );
          if (incomingBetter) {
            existing = candidate;
            existing.mergedSources = mergedSources;
          } else {
            this.scoutRepository.saveListing({
              ...candidate,
              lastSeenAtUtc: now,
              jobStatus: JobStatus.Open,
              freshnessState: 'ACTIVE',
              missingSyncCount: 0,
              mergedSources,
            });
            continue;
          }
        }
      }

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
          canonicalUrl,
          fingerprint,
          fuzzySignature,
          crossSourceKey,
          postedAtUtc: normalized.postedAtUtc,
          updatedAtUtc: normalized.updatedAtUtc,
          compensationText: normalized.compensationText,
          contentHash,
          firstSeenAtUtc: now,
          lastSeenAtUtc: now,
          jobStatus: JobStatus.Open,
          freshnessState: 'ACTIVE',
          missingSyncCount: 0,
          mergedSources: [board.sourceSystem],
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
      } else if (existing.contentHash !== contentHash || existing.jobStatus !== JobStatus.Open) {
        const refreshed: JobListing = {
          jobListingId: existing.jobListingId,
          sourceSystem: board.sourceSystem,
          sourceJobId: normalized.sourceJobId,
          boardSlug: normalized.boardSlug,
          companyName,
          jobTitle: normalized.jobTitle,
          locationText: normalized.locationText,
          departmentName: normalized.departmentName,
          descriptionText: normalized.descriptionText,
          applyUrl: normalized.applyUrl,
          canonicalUrl,
          fingerprint,
          fuzzySignature,
          crossSourceKey,
          postedAtUtc: normalized.postedAtUtc,
          updatedAtUtc: normalized.updatedAtUtc,
          compensationText: normalized.compensationText,
          contentHash,
          firstSeenAtUtc: existing.firstSeenAtUtc,
          lastSeenAtUtc: now,
          jobStatus: JobStatus.Open,
          freshnessState: 'ACTIVE',
          missingSyncCount: 0,
          mergedSources: existing.mergedSources ?? [board.sourceSystem],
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
        this.scoutRepository.saveListing({
          ...existing,
          lastSeenAtUtc: now,
          freshnessState: 'ACTIVE',
          missingSyncCount: 0,
        });
      }
    }

    // 3-strike freshness lifecycle (ACTIVE -> POSSIBLY_CLOSED -> CLOSED)
    const allBoardListings = this.scoutRepository.findListingsByBoardSlug(board.boardSlug);
    let closed = 0;
    for (const listing of allBoardListings) {
      if (listing.jobStatus === JobStatus.Open && !seenSourceJobIds.has(listing.sourceJobId)) {
        const misses = (listing.missingSyncCount ?? 0) + 1;
        if (misses >= MISSING_SYNCS_BEFORE_CLOSED) {
          this.scoutRepository.saveListing({
            ...listing,
            jobStatus: JobStatus.Closed,
            freshnessState: 'CLOSED',
            missingSyncCount: misses,
            lastSeenAtUtc: now,
          });
          this.eventEmitter.emit(SCOUT_EVENTS.JOB_CLOSED, {
            jobListingId: listing.jobListingId,
            jobTitle: listing.jobTitle,
            companyName: listing.companyName,
            occurredAtUtc: now,
          } satisfies JobListingClosedEvent);
          closed++;
        } else {
          this.scoutRepository.saveListing({
            ...listing,
            freshnessState: 'POSSIBLY_CLOSED',
            missingSyncCount: misses,
          });
        }
      }
    }

    this.scoutRepository.saveBoard({
      ...board,
      lastRefreshedAtUtc: now,
      consecutiveFailures: 0,
    });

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

    for (let i = 0; i < activeBoards.length; i++) {
      const board = activeBoards[i]!;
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

      if (i < activeBoards.length - 1) {
        await new Promise<void>((resolve) => setTimeout(resolve, SCOUT_CONFIG.delayBetweenBoardsMs));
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

  async getJobPay(jobListingId: string): Promise<LevelsFyiPayResult> {
    const listing = this.getJobById(jobListingId);
    return this.levelsFyiService.getPayForJob(
      listing.companyName,
      listing.jobTitle,
      listing.locationText,
    );
  }

  listOpenJobs(boardSlug?: string, options?: ListOpenJobsQuery): JobListing[] {
    return this.scoutRepository.findOpenListings(boardSlug, options);
  }
}
