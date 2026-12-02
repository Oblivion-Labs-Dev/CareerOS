import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { PilotMode, PilotRunStatus } from '../enums/pilot.enums';
import { FormField } from '../models/form-field.model';
import { PilotRun } from '../models/pilot-run.model';

interface PilotRunRow {
  pilot_run_id: string;
  candidate_profile_id: string;
  job_listing_id: string;
  company_name: string;
  job_title: string;
  apply_url: string;
  mode: string;
  status: string;
  fields_detected_json: string;
  fields_filled: number;
  fields_unanswered_json: string;
  ledger_entry_id: string | null;
  screenshot_path: string | null;
  policy_result_json: string | null;
  started_at: string;
  completed_at: string | null;
  duration_ms: number | null;
  error_message: string | null;
}

function mapRun(row: PilotRunRow): PilotRun {
  return {
    pilotRunId: row.pilot_run_id,
    candidateProfileId: row.candidate_profile_id,
    jobListingId: row.job_listing_id,
    companyName: row.company_name,
    jobTitle: row.job_title,
    applyUrl: row.apply_url,
    mode: row.mode as PilotMode,
    status: row.status as PilotRunStatus,
    fieldsDetected: JSON.parse(row.fields_detected_json || '[]') as FormField[],
    fieldsFilled: row.fields_filled,
    fieldsUnanswered: JSON.parse(row.fields_unanswered_json || '[]') as FormField[],
    ledgerEntryId: row.ledger_entry_id,
    screenshotPath: row.screenshot_path,
    startedAtUtc: new Date(row.started_at),
    completedAtUtc: row.completed_at ? new Date(row.completed_at) : null,
    durationMs: row.duration_ms,
    errorMessage: row.error_message,
  };
}

@Injectable()
export class PilotRepository {
  constructor(private readonly dbService: DatabaseService) {}

  saveRun(run: PilotRun, policyResult?: unknown): PilotRun {
    this.dbService.db
      .prepare(
        `INSERT INTO pilot_runs (
           pilot_run_id, candidate_profile_id, job_listing_id, company_name, job_title,
           apply_url, mode, status, fields_detected_json, fields_filled,
           fields_unanswered_json, ledger_entry_id, screenshot_path, policy_result_json,
           started_at, completed_at, duration_ms, error_message
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(pilot_run_id) DO UPDATE SET
           status = excluded.status,
           fields_detected_json = excluded.fields_detected_json,
           fields_filled = excluded.fields_filled,
           fields_unanswered_json = excluded.fields_unanswered_json,
           ledger_entry_id = excluded.ledger_entry_id,
           screenshot_path = excluded.screenshot_path,
           policy_result_json = COALESCE(excluded.policy_result_json, pilot_runs.policy_result_json),
           completed_at = excluded.completed_at,
           duration_ms = excluded.duration_ms,
           error_message = excluded.error_message`,
      )
      .run(
        run.pilotRunId,
        run.candidateProfileId,
        run.jobListingId,
        run.companyName,
        run.jobTitle,
        run.applyUrl,
        run.mode,
        run.status,
        JSON.stringify(run.fieldsDetected ?? []),
        run.fieldsFilled,
        JSON.stringify(run.fieldsUnanswered ?? []),
        run.ledgerEntryId ?? null,
        run.screenshotPath ?? null,
        policyResult ? JSON.stringify(policyResult) : null,
        run.startedAtUtc.toISOString(),
        run.completedAtUtc ? run.completedAtUtc.toISOString() : null,
        run.durationMs ?? null,
        run.errorMessage ?? null,
      );
    return { ...run };
  }

  findRunById(pilotRunId: string): PilotRun | undefined {
    const row = this.dbService.db
      .prepare('SELECT * FROM pilot_runs WHERE pilot_run_id = ?')
      .get(pilotRunId) as unknown as PilotRunRow | undefined;
    return row ? mapRun(row) : undefined;
  }

  findAllRuns(limit = 200): PilotRun[] {
    const rows = this.dbService.db
      .prepare('SELECT * FROM pilot_runs ORDER BY started_at DESC LIMIT ?')
      .all(limit) as unknown as PilotRunRow[];
    return rows.map(mapRun);
  }
}
