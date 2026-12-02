import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { VigilQueueItem } from '../models/vigil-queue-item.model';
import { VigilSettings } from '../models/vigil-settings.model';
import { AutoApplyRole, VigilQueueItemStatus } from '../enums/vigil.enums';

const VIGIL_SETTINGS_KEY = 'vigil_settings';

interface VigilRow {
  vigil_queue_item_id: string;
  candidate_profile_id: string;
  job_listing_id: string;
  company_name: string;
  job_title: string;
  apply_url: string;
  role: string | null;
  fit_score: number | null;
  status: string;
  ledger_entry_id: string | null;
  pilot_run_id: string | null;
  skip_reason: string | null;
  enqueued_at: string;
  applied_at: string | null;
}

function defaultSettings(): VigilSettings {
  return {
    enabled: false,
    maxPerNight: 0,
    minFitScore: 50,
    enabledRoles: [AutoApplyRole.SoftwareEngineer, AutoApplyRole.DevOps],
    nightStartHour: 22,
    nightEndHour: 6,
    updatedAtUtc: new Date(),
  };
}

function mapQueueRow(row: VigilRow): VigilQueueItem {
  return {
    vigilQueueItemId: row.vigil_queue_item_id,
    candidateProfileId: row.candidate_profile_id,
    jobListingId: row.job_listing_id,
    companyName: row.company_name,
    jobTitle: row.job_title,
    applyUrl: row.apply_url,
    role: row.role as AutoApplyRole | null,
    fitScore: row.fit_score,
    status: row.status as VigilQueueItemStatus,
    ledgerEntryId: row.ledger_entry_id,
    pilotRunId: row.pilot_run_id,
    skipReason: row.skip_reason,
    enqueuedAtUtc: new Date(row.enqueued_at),
    appliedAtUtc: row.applied_at ? new Date(row.applied_at) : null,
  };
}

@Injectable()
export class VigilRepository {
  constructor(private readonly dbService: DatabaseService) {}

  getSettings(): VigilSettings {
    const saved = this.dbService.getSetting<VigilSettings>(VIGIL_SETTINGS_KEY);
    if (!saved) return defaultSettings();
    return {
      ...defaultSettings(),
      ...saved,
      updatedAtUtc: new Date(saved.updatedAtUtc),
    };
  }

  saveSettings(settings: VigilSettings): VigilSettings {
    this.dbService.setSetting(VIGIL_SETTINGS_KEY, settings);
    return { ...settings };
  }

  saveItem(item: VigilQueueItem): VigilQueueItem {
    this.dbService.db
      .prepare(
        `INSERT INTO vigil_queue (
           vigil_queue_item_id, candidate_profile_id, job_listing_id, company_name, job_title,
           apply_url, role, fit_score, status, ledger_entry_id, pilot_run_id, skip_reason,
           enqueued_at, applied_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(vigil_queue_item_id) DO UPDATE SET
           role = excluded.role,
           fit_score = excluded.fit_score,
           status = excluded.status,
           ledger_entry_id = excluded.ledger_entry_id,
           pilot_run_id = excluded.pilot_run_id,
           skip_reason = excluded.skip_reason,
           enqueued_at = excluded.enqueued_at,
           applied_at = excluded.applied_at`,
      )
      .run(
        item.vigilQueueItemId,
        item.candidateProfileId,
        item.jobListingId,
        item.companyName,
        item.jobTitle,
        item.applyUrl,
        item.role ?? null,
        item.fitScore ?? null,
        item.status,
        item.ledgerEntryId ?? null,
        item.pilotRunId ?? null,
        item.skipReason ?? null,
        item.enqueuedAtUtc.toISOString(),
        item.appliedAtUtc ? item.appliedAtUtc.toISOString() : null,
      );
    return { ...item };
  }

  findItemById(vigilQueueItemId: string): VigilQueueItem | undefined {
    const row = this.dbService.db
      .prepare('SELECT * FROM vigil_queue WHERE vigil_queue_item_id = ?')
      .get(vigilQueueItemId) as unknown as VigilRow | undefined;
    return row ? mapQueueRow(row) : undefined;
  }

  findItemByJob(candidateProfileId: string, jobListingId: string): VigilQueueItem | undefined {
    const row = this.dbService.db
      .prepare('SELECT * FROM vigil_queue WHERE candidate_profile_id = ? AND job_listing_id = ? LIMIT 1')
      .get(candidateProfileId, jobListingId) as unknown as VigilRow | undefined;
    return row ? mapQueueRow(row) : undefined;
  }

  findAllItems(): VigilQueueItem[] {
    const rows = this.dbService.db
      .prepare('SELECT * FROM vigil_queue ORDER BY enqueued_at ASC')
      .all() as unknown as VigilRow[];
    return rows.map(mapQueueRow);
  }

  deleteItem(vigilQueueItemId: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM vigil_queue WHERE vigil_queue_item_id = ?')
      .run(vigilQueueItemId);
    return Number(res.changes) > 0;
  }

  clearAllPending(): void {
    this.dbService.db.prepare('DELETE FROM vigil_queue WHERE status = ?').run(VigilQueueItemStatus.Pending);
  }

  clearAll(): void {
    this.dbService.db.prepare('DELETE FROM vigil_queue').run();
  }
}
