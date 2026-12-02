import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { canonicalizeUrl } from '../../scout/utils/dedup.util';
import { ApplicationLifecycleStage } from '../enums/ledger.enums';
import {
  ApplicationOrigin,
  ApplicationTrackerEntry,
  BlockingContradictionRecord,
} from '../models/application-tracker-entry.model';
import { StageTransition } from '../models/stage-transition.model';
import { FilledQuestionAnswerRecord, SubmissionReceipt } from '../models/submission-receipt.model';

interface LedgerRow {
  application_tracker_entry_id: string;
  candidate_profile_id: string;
  job_listing_id: string;
  company_name: string;
  job_title: string;
  apply_url: string;
  canonical_url: string;
  pilot_run_id: string | null;
  application_origin: string;
  source_platform: string | null;
  location_text: string | null;
  notes: string | null;
  current_lifecycle_stage: string;
  stage_last_updated_at: string;
  submit_attempted_at: string | null;
  application_submitted_at: string | null;
  confirmed_at: string | null;
  confirmation_source: string | null;
  blocking_contradictions_json: string;
  created_at: string;
}

interface TransitionRow {
  stage_transition_id: string;
  application_tracker_entry_id: string;
  from_stage: string | null;
  to_stage: string;
  reason: string | null;
  transitioned_at: string;
}

interface ReceiptRow {
  receipt_id: string;
  candidate_profile_id: string;
  ledger_entry_id: string;
  pilot_run_id: string | null;
  job_listing_id: string;
  company_name: string;
  job_title: string;
  apply_url: string;
  resume_file_id: string | null;
  resume_filename: string | null;
  filled_qa_json: string;
  pre_submit_screenshot: string | null;
  confirmation_screenshot: string | null;
  policy_decision: string;
  submission_hash: string;
  created_at: string;
}

function mapEntry(row: LedgerRow): ApplicationTrackerEntry {
  return {
    applicationTrackerEntryId: row.application_tracker_entry_id,
    candidateProfileId: row.candidate_profile_id,
    jobListingId: row.job_listing_id,
    companyName: row.company_name,
    jobTitle: row.job_title,
    applyUrl: row.apply_url,
    pilotRunId: row.pilot_run_id,
    applicationOrigin: (row.application_origin || 'AUTOPILOT') as ApplicationOrigin,
    sourcePlatform: row.source_platform,
    locationText: row.location_text,
    notes: row.notes,
    currentLifecycleStage: row.current_lifecycle_stage as ApplicationLifecycleStage,
    stageLastUpdatedAtUtc: new Date(row.stage_last_updated_at),
    submitAttemptedAtUtc: row.submit_attempted_at ? new Date(row.submit_attempted_at) : null,
    applicationSubmittedAtUtc: row.application_submitted_at ? new Date(row.application_submitted_at) : null,
    confirmedAtUtc: row.confirmed_at ? new Date(row.confirmed_at) : null,
    confirmationSource: row.confirmation_source,
    blockingContradictions: JSON.parse(
      row.blocking_contradictions_json || '[]',
    ) as BlockingContradictionRecord[],
    createdAtUtc: new Date(row.created_at),
  };
}

function mapTransition(row: TransitionRow): StageTransition {
  return {
    transitionId: row.stage_transition_id,
    applicationTrackerEntryId: row.application_tracker_entry_id,
    previousLifecycleStage: row.from_stage as ApplicationLifecycleStage,
    newLifecycleStage: row.to_stage as ApplicationLifecycleStage,
    note: row.reason,
    transitionedAtUtc: new Date(row.transitioned_at),
  };
}

function mapReceipt(row: ReceiptRow): SubmissionReceipt {
  return {
    receiptId: row.receipt_id,
    candidateProfileId: row.candidate_profile_id,
    ledgerEntryId: row.ledger_entry_id,
    pilotRunId: row.pilot_run_id,
    jobListingId: row.job_listing_id,
    companyName: row.company_name,
    jobTitle: row.job_title,
    applyUrl: row.apply_url,
    resumeFileId: row.resume_file_id,
    resumeFilename: row.resume_filename,
    filledQa: JSON.parse(row.filled_qa_json || '[]') as FilledQuestionAnswerRecord[],
    preSubmitScreenshot: row.pre_submit_screenshot,
    confirmationScreenshot: row.confirmation_screenshot,
    policyDecision: row.policy_decision,
    submissionHash: row.submission_hash,
    createdAtUtc: new Date(row.created_at),
  };
}

@Injectable()
export class LedgerRepository implements OnModuleInit {
  private readonly logger = new Logger(LedgerRepository.name);

  constructor(private readonly dbService: DatabaseService) {}

  onModuleInit(): void {
    // Recover orphaned in-flight states safely after crash/restart:
    // - APPLYING WITH submitAttemptedAt -> SUBMISSION_UNKNOWN (never auto-retry)
    // - APPLYING WITHOUT submitAttemptedAt -> NEEDS_REVIEW (proven not clicked)
    // - Stale QUEUED -> removed so Vigil can re-enqueue cleanly
    const nowIso = new Date().toISOString();
    const resUnknown = this.dbService.db
      .prepare(
        `UPDATE ledger_entries
         SET current_lifecycle_stage = ?, stage_last_updated_at = ?
         WHERE current_lifecycle_stage = ? AND submit_attempted_at IS NOT NULL`,
      )
      .run(
        ApplicationLifecycleStage.SubmissionUnknown,
        nowIso,
        ApplicationLifecycleStage.Applying,
      );

    const resReview = this.dbService.db
      .prepare(
        `UPDATE ledger_entries
         SET current_lifecycle_stage = ?, stage_last_updated_at = ?
         WHERE current_lifecycle_stage = ? AND submit_attempted_at IS NULL`,
      )
      .run(
        ApplicationLifecycleStage.NeedsReview,
        nowIso,
        ApplicationLifecycleStage.Applying,
      );

    const resQueued = this.dbService.db
      .prepare('DELETE FROM ledger_entries WHERE current_lifecycle_stage = ?')
      .run(ApplicationLifecycleStage.Queued);

    if (
      Number(resUnknown.changes) > 0 ||
      Number(resReview.changes) > 0 ||
      Number(resQueued.changes) > 0
    ) {
      this.logger.log(
        `Recovered ghost ledger entries: ${resUnknown.changes} → SUBMISSION_UNKNOWN, ${resReview.changes} → NEEDS_REVIEW, ${resQueued.changes} stale QUEUED removed`,
      );
    }
  }

  saveEntry(entry: ApplicationTrackerEntry): ApplicationTrackerEntry {
    const canonicalUrl = canonicalizeUrl(entry.applyUrl);
    this.dbService.db
      .prepare(
        `INSERT INTO ledger_entries (
           application_tracker_entry_id, candidate_profile_id, job_listing_id, company_name,
           job_title, apply_url, canonical_url, pilot_run_id, application_origin,
           source_platform, location_text, notes, current_lifecycle_stage,
           stage_last_updated_at, submit_attempted_at, application_submitted_at,
           confirmed_at, confirmation_source, blocking_contradictions_json, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(application_tracker_entry_id) DO UPDATE SET
           job_listing_id = excluded.job_listing_id,
           company_name = excluded.company_name,
           job_title = excluded.job_title,
           apply_url = excluded.apply_url,
           canonical_url = excluded.canonical_url,
           pilot_run_id = excluded.pilot_run_id,
           application_origin = excluded.application_origin,
           source_platform = excluded.source_platform,
           location_text = excluded.location_text,
           notes = excluded.notes,
           current_lifecycle_stage = excluded.current_lifecycle_stage,
           stage_last_updated_at = excluded.stage_last_updated_at,
           submit_attempted_at = excluded.submit_attempted_at,
           application_submitted_at = excluded.application_submitted_at,
           confirmed_at = excluded.confirmed_at,
           confirmation_source = excluded.confirmation_source,
           blocking_contradictions_json = excluded.blocking_contradictions_json`,
      )
      .run(
        entry.applicationTrackerEntryId,
        entry.candidateProfileId,
        entry.jobListingId,
        entry.companyName,
        entry.jobTitle,
        entry.applyUrl,
        canonicalUrl,
        entry.pilotRunId,
        entry.applicationOrigin ?? 'AUTOPILOT',
        entry.sourcePlatform ?? null,
        entry.locationText ?? null,
        entry.notes ?? null,
        entry.currentLifecycleStage,
        entry.stageLastUpdatedAtUtc.toISOString(),
        entry.submitAttemptedAtUtc ? entry.submitAttemptedAtUtc.toISOString() : null,
        entry.applicationSubmittedAtUtc ? entry.applicationSubmittedAtUtc.toISOString() : null,
        entry.confirmedAtUtc ? entry.confirmedAtUtc.toISOString() : null,
        entry.confirmationSource ?? null,
        JSON.stringify(entry.blockingContradictions ?? []),
        entry.createdAtUtc.toISOString(),
      );
    return { ...entry };
  }

  findEntryById(id: string): ApplicationTrackerEntry | undefined {
    const row = this.dbService.db
      .prepare('SELECT * FROM ledger_entries WHERE application_tracker_entry_id = ?')
      .get(id) as unknown as LedgerRow | undefined;
    return row ? mapEntry(row) : undefined;
  }

  findEntryByJob(candidateProfileId: string, jobListingId: string): ApplicationTrackerEntry | undefined {
    const row = this.dbService.db
      .prepare('SELECT * FROM ledger_entries WHERE candidate_profile_id = ? AND job_listing_id = ? LIMIT 1')
      .get(candidateProfileId, jobListingId) as unknown as LedgerRow | undefined;
    return row ? mapEntry(row) : undefined;
  }

  findEntryByApplyUrl(candidateProfileId: string, applyUrl: string): ApplicationTrackerEntry | undefined {
    const canonical = canonicalizeUrl(applyUrl);
    if (!canonical) return undefined;
    const row = this.dbService.db
      .prepare('SELECT * FROM ledger_entries WHERE candidate_profile_id = ? AND canonical_url = ? LIMIT 1')
      .get(candidateProfileId, canonical) as unknown as LedgerRow | undefined;
    return row ? mapEntry(row) : undefined;
  }

  findAllEntries(candidateProfileId?: string): ApplicationTrackerEntry[] {
    const rows = candidateProfileId
      ? (this.dbService.db
          .prepare('SELECT * FROM ledger_entries WHERE candidate_profile_id = ? ORDER BY created_at DESC')
          .all(candidateProfileId) as unknown as LedgerRow[])
      : (this.dbService.db
          .prepare('SELECT * FROM ledger_entries ORDER BY created_at DESC')
          .all() as unknown as LedgerRow[]);
    return rows.map(mapEntry);
  }

  saveTransition(transition: StageTransition): StageTransition {
    this.dbService.db
      .prepare(
        `INSERT INTO stage_transitions (
           stage_transition_id, application_tracker_entry_id, from_stage, to_stage, reason, transitioned_at
         ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        transition.transitionId,
        transition.applicationTrackerEntryId,
        transition.previousLifecycleStage ?? null,
        transition.newLifecycleStage,
        transition.note ?? null,
        transition.transitionedAtUtc.toISOString(),
      );
    return { ...transition };
  }

  findTransitionsByEntry(applicationTrackerEntryId: string): StageTransition[] {
    const rows = this.dbService.db
      .prepare('SELECT * FROM stage_transitions WHERE application_tracker_entry_id = ? ORDER BY transitioned_at ASC')
      .all(applicationTrackerEntryId) as unknown as TransitionRow[];
    return rows.map(mapTransition);
  }

  saveReceipt(receipt: SubmissionReceipt): SubmissionReceipt {
    this.dbService.db
      .prepare(
        `INSERT INTO submission_receipts (
           receipt_id, candidate_profile_id, ledger_entry_id, pilot_run_id, job_listing_id,
           company_name, job_title, apply_url, resume_file_id, resume_filename,
           filled_qa_json, pre_submit_screenshot, confirmation_screenshot,
           policy_decision, submission_hash, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(receipt_id) DO UPDATE SET
           confirmation_screenshot = excluded.confirmation_screenshot,
           policy_decision = excluded.policy_decision`,
      )
      .run(
        receipt.receiptId,
        receipt.candidateProfileId,
        receipt.ledgerEntryId,
        receipt.pilotRunId,
        receipt.jobListingId,
        receipt.companyName,
        receipt.jobTitle,
        receipt.applyUrl,
        receipt.resumeFileId,
        receipt.resumeFilename,
        JSON.stringify(receipt.filledQa),
        receipt.preSubmitScreenshot,
        receipt.confirmationScreenshot,
        receipt.policyDecision,
        receipt.submissionHash,
        receipt.createdAtUtc.toISOString(),
      );
    return receipt;
  }

  findReceiptByLedgerEntryId(ledgerEntryId: string): SubmissionReceipt | null {
    const row = this.dbService.db
      .prepare('SELECT * FROM submission_receipts WHERE ledger_entry_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(ledgerEntryId) as unknown as ReceiptRow | undefined;
    return row ? mapReceipt(row) : null;
  }

  deleteEntry(applicationTrackerEntryId: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM ledger_entries WHERE application_tracker_entry_id = ?')
      .run(applicationTrackerEntryId);
    return Number(res.changes) > 0;
  }

  clearAll(): void {
    this.dbService.transaction(() => {
      this.dbService.db.prepare('DELETE FROM submission_receipts').run();
      this.dbService.db.prepare('DELETE FROM stage_transitions').run();
      this.dbService.db.prepare('DELETE FROM ledger_entries').run();
    });
  }
}
