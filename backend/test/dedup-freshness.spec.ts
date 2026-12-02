import { afterAll, describe, expect, it } from 'vitest';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DatabaseService } from '../src/database/database.service';
import { JobBoardSource, JobStatus } from '../src/scout/enums/scout.enums';
import { ScoutRepository } from '../src/scout/repositories/scout.repository';
import { LevelsFyiService } from '../src/scout/services/levels-fyi.service';
import { ScoutService } from '../src/scout/services/scout.service';
import {
  canonicalizeUrl,
  computeCrossSourceKey,
  computeFuzzySignature,
  computeJobFingerprint,
} from '../src/scout/utils/dedup.util';
import { cleanupTestDb, createTestDb } from './helpers';

describe('Scout 3-Tier Deduplication & 3-Strike Freshness', () => {
  let dbService: DatabaseService | null = null;
  let dbPath = '';

  afterAll(() => {
    cleanupTestDb(dbService, dbPath);
  });

  it('canonicalizes ATS URLs by stripping tracking params while keeping job IDs', () => {
    const clean = canonicalizeUrl(
      'https://boards.greenhouse.io/stripe/jobs/76543?gh_jid=76543&utm_source=linkedin&gh_src=abc123',
    );
    expect(clean).toBe('https://boards.greenhouse.io/stripe/jobs/76543?gh_jid=76543');
  });

  it('produces identical fingerprints and fuzzy/cross-source signatures for equivalent postings', () => {
    const fp1 = computeJobFingerprint({
      companyName: 'Stripe, Inc.',
      jobTitle: 'Backend Engineer',
      locationText: 'San Francisco, CA',
      applyUrl: 'https://boards.greenhouse.io/stripe/jobs/101?utm_source=x',
    });
    const fp2 = computeJobFingerprint({
      companyName: 'Stripe',
      jobTitle: 'Backend Engineer',
      locationText: 'San Francisco, CA',
      applyUrl: 'https://boards.greenhouse.io/stripe/jobs/101?gh_src=y',
    });
    expect(fp1).toBe(fp2);

    const fuzzy1 = computeFuzzySignature({
      companyName: 'Stripe Inc.',
      jobTitle: 'Senior Backend Engineer',
      locationText: 'Seattle, WA, United States',
      descriptionText: 'Build reliable payment infrastructure in Go and Ruby.',
    });
    const fuzzy2 = computeFuzzySignature({
      companyName: 'Stripe',
      jobTitle: 'Backend Engineer II',
      locationText: 'Seattle, WA',
      descriptionText: 'Build reliable payment infrastructure in Go and Ruby.',
    });
    expect(fuzzy1).toBe(fuzzy2);
    expect(computeCrossSourceKey({ companyName: 'Stripe Inc.', jobTitle: 'Backend Engineer' })).toBe(
      computeCrossSourceKey({ companyName: 'Stripe', jobTitle: 'Backend Engineer' }),
    );
  });

  it('transitions missing listings ACTIVE -> POSSIBLY_CLOSED -> CLOSED after 3 missing syncs', async () => {
    const setup = createTestDb('scout-fresh');
    dbService = setup.dbService;
    dbPath = setup.dbPath;

    const repo = new ScoutRepository(dbService);
    const fakeConnector = {
      fetchListings: async () => [],
    } as never;

    let jobsToReturn = [
      {
        sourceJobId: 'ext-1',
        boardSlug: 'testco',
        companyName: 'TestCo',
        jobTitle: 'Platform Engineer',
        locationText: 'Remote',
        departmentName: 'Infrastructure',
        descriptionText: 'Maintain cloud infrastructure.',
        applyUrl: 'https://boards.greenhouse.io/testco/jobs/ext-1',
        postedAtUtc: new Date(),
        updatedAtUtc: new Date(),
        compensationText: null,
      },
    ];

    const ghConnector = {
      fetchListings: async () => jobsToReturn,
    } as never;

    const scout = new ScoutService(
      repo,
      new LevelsFyiService(),
      ghConnector,
      fakeConnector,
      fakeConnector,
      fakeConnector,
      fakeConnector,
      fakeConnector,
      fakeConnector,
      fakeConnector,
      fakeConnector,
      fakeConnector,
      fakeConnector,
      fakeConnector,
      fakeConnector,
      new EventEmitter2(),
    );

    const board = scout.addBoard({
      sourceSystem: JobBoardSource.Greenhouse,
      boardSlug: 'testco',
      companyName: 'TestCo',
    });

    await scout.refreshBoard(board.jobBoardId);
    let listing = repo.findListingBySourceKey(JobBoardSource.Greenhouse, 'ext-1')!;
    expect(listing.freshnessState).toBe('ACTIVE');
    expect(listing.missingSyncCount).toBe(0);

    // Listing disappears from feed
    jobsToReturn = [];
    await scout.refreshBoard(board.jobBoardId);
    listing = repo.findListingBySourceKey(JobBoardSource.Greenhouse, 'ext-1')!;
    expect(listing.freshnessState).toBe('POSSIBLY_CLOSED');
    expect(listing.missingSyncCount).toBe(1);
    expect(listing.jobStatus).toBe(JobStatus.Open);

    await scout.refreshBoard(board.jobBoardId);
    listing = repo.findListingBySourceKey(JobBoardSource.Greenhouse, 'ext-1')!;
    expect(listing.freshnessState).toBe('POSSIBLY_CLOSED');
    expect(listing.missingSyncCount).toBe(2);
    expect(listing.jobStatus).toBe(JobStatus.Open);

    // 3rd consecutive missing sync -> CLOSED
    const res3 = await scout.refreshBoard(board.jobBoardId);
    expect(res3.closed).toBe(1);
    listing = repo.findListingBySourceKey(JobBoardSource.Greenhouse, 'ext-1')!;
    expect(listing.freshnessState).toBe('CLOSED');
    expect(listing.jobStatus).toBe(JobStatus.Closed);
  });
});
