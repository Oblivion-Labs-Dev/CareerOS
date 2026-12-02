import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { existsSync, mkdirSync } from 'fs';
import { dirname, resolve } from 'path';
import { DatabaseSync } from 'node:sqlite';

export function resolveProjectRoot(): string {
  const cwd = process.cwd();
  if (existsSync(resolve(cwd, 'backend')) && existsSync(resolve(cwd, 'frontend'))) {
    return cwd;
  }
  if (existsSync(resolve(cwd, 'zapply', 'backend')) && existsSync(resolve(cwd, 'zapply', 'frontend'))) {
    return resolve(cwd, 'zapply');
  }
  if (existsSync(resolve(cwd, '..', 'backend')) && existsSync(resolve(cwd, '..', 'frontend'))) {
    return resolve(cwd, '..');
  }
  return cwd;
}

export interface ClaimIdentityInput {
  claimKey: string;
  candidateProfileId: string;
  jobListingId: string;
  ownerRunId: string;
  ttlSeconds?: number;
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private conn: DatabaseSync | null = null;
  private initialized = false;

  readonly dbPath: string;

  constructor() {
    const envPath = (process.env.ZAPPLY_DB_PATH ?? '').trim();
    this.dbPath = envPath || resolve(resolveProjectRoot(), 'data', 'zapply.db');
  }

  onModuleInit(): void {
    this.ensureConnected();
  }

  onModuleDestroy(): void {
    this.close();
  }

  get db(): DatabaseSync {
    this.ensureConnected();
    return this.conn!;
  }

  ensureConnected(): void {
    if (this.initialized && this.conn) return;
    if (this.dbPath !== ':memory:') {
      mkdirSync(dirname(this.dbPath), { recursive: true });
    }
    const db = new DatabaseSync(this.dbPath);
    if (this.dbPath !== ':memory:') {
      db.exec('PRAGMA journal_mode=WAL;');
      db.exec('PRAGMA journal_size_limit=67108864;');
    }
    db.exec('PRAGMA busy_timeout=30000;');
    db.exec('PRAGMA synchronous=NORMAL;');
    db.exec('PRAGMA foreign_keys=ON;');

    this.conn = db;
    this.createSchema(db);
    this.initialized = true;
    this.logger.log(`SQLite initialized (${this.dbPath === ':memory:' ? ':memory:' : this.dbPath})`);
  }

  close(): void {
    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore close errors on shutdown
      }
      this.conn = null;
      this.initialized = false;
    }
  }

  transaction<T>(fn: () => T): T {
    const db = this.db;
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  getSetting<T>(key: string): T | null {
    const row = this.db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get(key) as { value_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.value_json) as T;
    } catch {
      return null;
    }
  }

  setSetting<T>(key: string, value: T): void {
    this.db
      .prepare(
        `INSERT INTO app_settings (key, value_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at = excluded.updated_at`,
      )
      .run(key, JSON.stringify(value), new Date().toISOString());
  }

  deleteSetting(key: string): void {
    this.db.prepare('DELETE FROM app_settings WHERE key = ?').run(key);
  }

  /**
   * Atomic mutual-exclusion lease keyed by canonical ATS posting ID.
   * Ensures duplicate DB rows or concurrent processes (batch vs assisted-fill)
   * can never apply to the same posting simultaneously.
   */
  claimApplicationIdentity(input: ClaimIdentityInput): boolean {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresIso = new Date(nowMs + (input.ttlSeconds ?? 900) * 1000).toISOString();

    const row = this.db
      .prepare(
        `INSERT INTO application_claims (
           claim_key, candidate_profile_id, job_listing_id, owner_run_id, leased_at, expires_at
         ) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(claim_key) DO UPDATE SET
           candidate_profile_id = excluded.candidate_profile_id,
           job_listing_id = excluded.job_listing_id,
           owner_run_id = excluded.owner_run_id,
           leased_at = excluded.leased_at,
           expires_at = excluded.expires_at
         WHERE application_claims.expires_at <= ?
            OR application_claims.owner_run_id = ?
         RETURNING claim_key`,
      )
      .get(
        input.claimKey,
        input.candidateProfileId,
        input.jobListingId,
        input.ownerRunId,
        nowIso,
        expiresIso,
        nowIso,
        input.ownerRunId,
      ) as { claim_key: string } | undefined;

    return Boolean(row?.claim_key);
  }

  releaseApplicationClaim(claimKey: string, ownerRunId?: string): void {
    if (ownerRunId) {
      this.db
        .prepare('DELETE FROM application_claims WHERE claim_key = ? AND owner_run_id = ?')
        .run(claimKey, ownerRunId);
    } else {
      this.db.prepare('DELETE FROM application_claims WHERE claim_key = ?').run(claimKey);
    }
  }

  getActiveClaim(claimKey: string): {
    claimKey: string;
    candidateProfileId: string;
    jobListingId: string;
    ownerRunId: string;
    leasedAt: string;
    expiresAt: string;
  } | null {
    const nowIso = new Date().toISOString();
    const row = this.db
      .prepare(
        `SELECT claim_key, candidate_profile_id, job_listing_id, owner_run_id, leased_at, expires_at
         FROM application_claims
         WHERE claim_key = ? AND expires_at > ?`,
      )
      .get(claimKey, nowIso) as
      | {
          claim_key: string;
          candidate_profile_id: string;
          job_listing_id: string;
          owner_run_id: string;
          leased_at: string;
          expires_at: string;
        }
      | undefined;

    if (!row) return null;
    return {
      claimKey: row.claim_key,
      candidateProfileId: row.candidate_profile_id,
      jobListingId: row.job_listing_id,
      ownerRunId: row.owner_run_id,
      leasedAt: row.leased_at,
      expiresAt: row.expires_at,
    };
  }

  listActiveClaims(): Array<{
    claimKey: string;
    candidateProfileId: string;
    jobListingId: string;
    ownerRunId: string;
    leasedAt: string;
    expiresAt: string;
  }> {
    const nowIso = new Date().toISOString();
    const rows = this.db
      .prepare(
        `SELECT claim_key, candidate_profile_id, job_listing_id, owner_run_id, leased_at, expires_at
         FROM application_claims
         WHERE expires_at > ?
         ORDER BY leased_at DESC`,
      )
      .all(nowIso) as Array<{
      claim_key: string;
      candidate_profile_id: string;
      job_listing_id: string;
      owner_run_id: string;
      leased_at: string;
      expires_at: string;
    }>;

    return rows.map((row) => ({
      claimKey: row.claim_key,
      candidateProfileId: row.candidate_profile_id,
      jobListingId: row.job_listing_id,
      ownerRunId: row.owner_run_id,
      leasedAt: row.leased_at,
      expiresAt: row.expires_at,
    }));
  }

  private createSchema(db: DatabaseSync): void {
    db.exec(`
      CREATE TABLE IF NOT EXISTS profiles (
        candidate_profile_id TEXT PRIMARY KEY,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS work_experiences (
        work_experience_entry_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL REFERENCES profiles(candidate_profile_id) ON DELETE CASCADE,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_work_exp_profile ON work_experiences(candidate_profile_id);

      CREATE TABLE IF NOT EXISTS education_entries (
        education_entry_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL REFERENCES profiles(candidate_profile_id) ON DELETE CASCADE,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_edu_profile ON education_entries(candidate_profile_id);

      CREATE TABLE IF NOT EXISTS skill_entries (
        skill_entry_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL REFERENCES profiles(candidate_profile_id) ON DELETE CASCADE,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_skill_profile ON skill_entries(candidate_profile_id);

      CREATE TABLE IF NOT EXISTS project_entries (
        project_entry_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL REFERENCES profiles(candidate_profile_id) ON DELETE CASCADE,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_proj_profile ON project_entries(candidate_profile_id);

      CREATE TABLE IF NOT EXISTS certification_entries (
        certification_entry_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL REFERENCES profiles(candidate_profile_id) ON DELETE CASCADE,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_cert_profile ON certification_entries(candidate_profile_id);

      CREATE TABLE IF NOT EXISTS resume_files (
        resume_file_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL REFERENCES profiles(candidate_profile_id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        file_path TEXT NOT NULL,
        original_filename TEXT,
        mime_type TEXT,
        extracted_text TEXT,
        tags_json TEXT NOT NULL DEFAULT '[]',
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_resume_profile ON resume_files(candidate_profile_id);

      CREATE TABLE IF NOT EXISTS job_boards (
        job_board_id TEXT PRIMARY KEY,
        source_system TEXT NOT NULL,
        board_slug TEXT NOT NULL,
        company_name TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        added_at TEXT NOT NULL,
        last_refreshed_at TEXT,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        UNIQUE(source_system, board_slug)
      );

      CREATE TABLE IF NOT EXISTS job_listings (
        job_listing_id TEXT PRIMARY KEY,
        source_system TEXT NOT NULL,
        source_job_id TEXT NOT NULL,
        board_slug TEXT NOT NULL,
        company_name TEXT NOT NULL,
        job_title TEXT NOT NULL,
        location_text TEXT NOT NULL,
        department_name TEXT,
        description_text TEXT NOT NULL,
        apply_url TEXT NOT NULL,
        canonical_url TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        fuzzy_signature TEXT NOT NULL,
        cross_source_key TEXT NOT NULL,
        posted_at TEXT,
        updated_at TEXT,
        compensation_text TEXT,
        content_hash TEXT NOT NULL,
        first_seen_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        job_status TEXT NOT NULL,
        freshness_state TEXT NOT NULL DEFAULT 'ACTIVE',
        missing_sync_count INTEGER NOT NULL DEFAULT 0,
        merged_sources_json TEXT NOT NULL DEFAULT '[]',
        UNIQUE(source_system, source_job_id)
      );
      CREATE INDEX IF NOT EXISTS idx_jobs_status_board ON job_listings(job_status, board_slug);
      CREATE INDEX IF NOT EXISTS idx_jobs_canonical_url ON job_listings(canonical_url);
      CREATE INDEX IF NOT EXISTS idx_jobs_fingerprint ON job_listings(fingerprint);
      CREATE INDEX IF NOT EXISTS idx_jobs_cross_source ON job_listings(cross_source_key);
      CREATE INDEX IF NOT EXISTS idx_jobs_company ON job_listings(company_name);

      CREATE TABLE IF NOT EXISTS ledger_entries (
        application_tracker_entry_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL,
        job_listing_id TEXT NOT NULL,
        company_name TEXT NOT NULL,
        job_title TEXT NOT NULL,
        apply_url TEXT NOT NULL,
        canonical_url TEXT NOT NULL,
        pilot_run_id TEXT,
        application_origin TEXT NOT NULL DEFAULT 'AUTOPILOT',
        source_platform TEXT,
        location_text TEXT,
        notes TEXT,
        current_lifecycle_stage TEXT NOT NULL,
        stage_last_updated_at TEXT NOT NULL,
        submit_attempted_at TEXT,
        application_submitted_at TEXT,
        confirmed_at TEXT,
        confirmation_source TEXT,
        blocking_contradictions_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ledger_profile_job ON ledger_entries(candidate_profile_id, job_listing_id);
      CREATE INDEX IF NOT EXISTS idx_ledger_profile_url ON ledger_entries(candidate_profile_id, canonical_url);
      CREATE INDEX IF NOT EXISTS idx_ledger_stage ON ledger_entries(current_lifecycle_stage);

      CREATE TABLE IF NOT EXISTS stage_transitions (
        stage_transition_id TEXT PRIMARY KEY,
        application_tracker_entry_id TEXT NOT NULL REFERENCES ledger_entries(application_tracker_entry_id) ON DELETE CASCADE,
        from_stage TEXT,
        to_stage TEXT NOT NULL,
        reason TEXT,
        transitioned_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_transitions_entry ON stage_transitions(application_tracker_entry_id);

      CREATE TABLE IF NOT EXISTS application_claims (
        claim_key TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL,
        job_listing_id TEXT NOT NULL,
        owner_run_id TEXT NOT NULL,
        leased_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_claims_expires ON application_claims(expires_at);

      CREATE TABLE IF NOT EXISTS vigil_queue (
        vigil_queue_item_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL,
        job_listing_id TEXT NOT NULL,
        company_name TEXT NOT NULL,
        job_title TEXT NOT NULL,
        apply_url TEXT NOT NULL,
        role TEXT,
        fit_score REAL,
        status TEXT NOT NULL,
        ledger_entry_id TEXT,
        pilot_run_id TEXT,
        skip_reason TEXT,
        enqueued_at TEXT NOT NULL,
        applied_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_vigil_status ON vigil_queue(status);

      CREATE TABLE IF NOT EXISTS pilot_runs (
        pilot_run_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL,
        job_listing_id TEXT NOT NULL,
        company_name TEXT NOT NULL,
        job_title TEXT NOT NULL,
        apply_url TEXT NOT NULL,
        mode TEXT NOT NULL,
        status TEXT NOT NULL,
        fields_detected_json TEXT NOT NULL DEFAULT '[]',
        fields_filled INTEGER NOT NULL DEFAULT 0,
        fields_unanswered_json TEXT NOT NULL DEFAULT '[]',
        ledger_entry_id TEXT,
        screenshot_path TEXT,
        policy_result_json TEXT,
        started_at TEXT NOT NULL,
        completed_at TEXT,
        duration_ms INTEGER,
        error_message TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_pilot_runs_started ON pilot_runs(started_at DESC);

      CREATE TABLE IF NOT EXISTS submission_receipts (
        receipt_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL,
        ledger_entry_id TEXT NOT NULL,
        pilot_run_id TEXT,
        job_listing_id TEXT NOT NULL,
        company_name TEXT NOT NULL,
        job_title TEXT NOT NULL,
        apply_url TEXT NOT NULL,
        resume_file_id TEXT,
        resume_filename TEXT,
        filled_qa_json TEXT NOT NULL DEFAULT '[]',
        pre_submit_screenshot TEXT,
        confirmation_screenshot TEXT,
        policy_decision TEXT NOT NULL,
        submission_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_receipts_ledger ON submission_receipts(ledger_entry_id);

      CREATE TABLE IF NOT EXISTS recall_answers (
        recall_answer_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL DEFAULT '',
        question_label TEXT NOT NULL,
        normalized_label TEXT NOT NULL,
        answer_text TEXT NOT NULL,
        scope TEXT NOT NULL,
        company_name TEXT,
        provenance TEXT NOT NULL DEFAULT 'USER_SAVED',
        use_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        last_used_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_recall_norm ON recall_answers(normalized_label);

      CREATE TABLE IF NOT EXISTS deferred_jobs (
        deferred_job_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL,
        job_listing_id TEXT NOT NULL,
        company_name TEXT NOT NULL,
        job_title TEXT NOT NULL,
        apply_url TEXT NOT NULL,
        fit_score REAL,
        reason TEXT NOT NULL,
        cap_detail TEXT,
        next_eligible_at TEXT,
        deferred_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS outreach_prospects (
        prospect_id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        payload_json TEXT NOT NULL,
        match_score REAL NOT NULL DEFAULT 0,
        discovered_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS outreach_drafts (
        draft_id TEXT PRIMARY KEY,
        prospect_id TEXT NOT NULL,
        prospect_email TEXT NOT NULL,
        status TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS accomplishments (
        accomplishment_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Engineering',
        situation TEXT NOT NULL DEFAULT '',
        task TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL DEFAULT '',
        result TEXT NOT NULL DEFAULT '',
        metrics_json TEXT NOT NULL DEFAULT '[]',
        skills_json TEXT NOT NULL DEFAULT '[]',
        company_name TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_accomplishments_profile ON accomplishments(candidate_profile_id);

      CREATE TABLE IF NOT EXISTS cover_letters (
        cover_letter_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL DEFAULT '',
        company_name TEXT NOT NULL,
        job_title TEXT NOT NULL,
        job_description TEXT NOT NULL DEFAULT '',
        content TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'grounded-template',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS referrals (
        referral_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL DEFAULT '',
        contact_name TEXT NOT NULL,
        contact_email TEXT,
        contact_role TEXT,
        company_name TEXT NOT NULL,
        target_role TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'DRAFTED',
        notes TEXT,
        linked_url TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS target_companies (
        target_company_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL DEFAULT '',
        company_name TEXT NOT NULL,
        tier TEXT NOT NULL DEFAULT 'TIER_1',
        max_applications INTEGER NOT NULL DEFAULT 3,
        careers_url TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS market_targets (
        market_target_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL DEFAULT '',
        name TEXT NOT NULL,
        region_type TEXT NOT NULL DEFAULT 'DOMESTIC',
        locations_json TEXT NOT NULL DEFAULT '[]',
        max_posting_age_days INTEGER NOT NULL DEFAULT 30,
        visa_notes TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS interview_prep_items (
        prep_item_id TEXT PRIMARY KEY,
        candidate_profile_id TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Behavioral',
        topic TEXT NOT NULL,
        company_name TEXT,
        status TEXT NOT NULL DEFAULT 'TODO',
        notes TEXT,
        linked_accomplishment_ids_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }
}
