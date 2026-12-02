import { afterAll, describe, expect, it } from 'vitest';
import { DatabaseService } from '../src/database/database.service';
import { cleanupTestDb, createTestDb } from './helpers';

describe('DatabaseService (SQLite WAL & atomic claims)', () => {
  let dbService: DatabaseService | null = null;
  let dbPath = '';

  afterAll(() => {
    cleanupTestDb(dbService, dbPath);
  });

  it('initializes SQLite in WAL mode with core Zapply tables', () => {
    const setup = createTestDb('db');
    dbService = setup.dbService;
    dbPath = setup.dbPath;

    const journalRow = dbService.db.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
    expect(journalRow.journal_mode.toLowerCase()).toBe('wal');

    const tableRows = dbService.db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as Array<{ name: string }>;
    const tableNames = new Set(tableRows.map((r) => r.name));

    for (const expected of [
      'profiles',
      'resume_files',
      'job_boards',
      'job_listings',
      'ledger_entries',
      'submission_receipts',
      'application_claims',
      'app_settings',
      'recall_answers',
      'outreach_prospects',
    ]) {
      expect(tableNames.has(expected)).toBe(true);
    }
  });

  it('enforces atomic lease exclusion via claimApplicationIdentity and releaseApplicationClaim', () => {
    const db = dbService!;
    const key = 'prf_1::https://boards.greenhouse.io/acme/jobs/123';

    const first = db.claimApplicationIdentity({
      claimKey: key,
      candidateProfileId: 'prf_1',
      jobListingId: 'job_123',
      ownerRunId: 'run_A',
      ttlSeconds: 300,
    });
    expect(first).toBe(true);

    // Different run cannot steal an active unexpired claim
    const second = db.claimApplicationIdentity({
      claimKey: key,
      candidateProfileId: 'prf_1',
      jobListingId: 'job_123',
      ownerRunId: 'run_B',
      ttlSeconds: 300,
    });
    expect(second).toBe(false);

    // Same run can renew idempotently
    const renewed = db.claimApplicationIdentity({
      claimKey: key,
      candidateProfileId: 'prf_1',
      jobListingId: 'job_123',
      ownerRunId: 'run_A',
      ttlSeconds: 300,
    });
    expect(renewed).toBe(true);

    // Release from wrong run leaves claim intact
    db.releaseApplicationClaim(key, 'run_B');
    expect(db.getActiveClaim(key)?.ownerRunId).toBe('run_A');

    // Release from owner clears claim so run_B can acquire it
    db.releaseApplicationClaim(key, 'run_A');
    expect(db.getActiveClaim(key)).toBeNull();

    const third = db.claimApplicationIdentity({
      claimKey: key,
      candidateProfileId: 'prf_1',
      jobListingId: 'job_123',
      ownerRunId: 'run_B',
      ttlSeconds: 300,
    });
    expect(third).toBe(true);
  });
});
