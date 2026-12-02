import { Injectable } from '@nestjs/common';
import { statSync } from 'fs';
import { DatabaseService } from '../../database/database.service';
import {
  Accomplishment,
  CoverLetterRecord,
  InterviewPrepItem,
  MarketRegionType,
  MarketTargetRecord,
  PrepStatus,
  ReferralRecord,
  ReferralStatus,
  SystemDiagnosticsSnapshot,
  TargetCompanyRecord,
  TargetCompanyTier,
} from '../models/misc.models';

function parseJsonArray(raw: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

@Injectable()
export class MiscRepository {
  constructor(private readonly dbService: DatabaseService) {}

  // ── Accomplishments / Story Corpus ──────────────────────────────────────────

  listAccomplishments(candidateProfileId?: string): Accomplishment[] {
    const sql = candidateProfileId
      ? 'SELECT * FROM accomplishments WHERE candidate_profile_id = ? ORDER BY updated_at DESC'
      : 'SELECT * FROM accomplishments ORDER BY updated_at DESC';
    const rows = (
      candidateProfileId
        ? this.dbService.db.prepare(sql).all(candidateProfileId)
        : this.dbService.db.prepare(sql).all()
    ) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      accomplishmentId: String(r.accomplishment_id),
      candidateProfileId: String(r.candidate_profile_id ?? ''),
      title: String(r.title),
      category: String(r.category ?? 'Engineering'),
      situation: String(r.situation ?? ''),
      task: String(r.task ?? ''),
      action: String(r.action ?? ''),
      result: String(r.result ?? ''),
      metrics: parseJsonArray(r.metrics_json as string),
      skills: parseJsonArray(r.skills_json as string),
      companyName: (r.company_name as string | null) ?? null,
      createdAtUtc: String(r.created_at),
      updatedAtUtc: String(r.updated_at),
    }));
  }

  findAccomplishment(id: string): Accomplishment | null {
    return this.listAccomplishments().find((a) => a.accomplishmentId === id) ?? null;
  }

  saveAccomplishment(item: Accomplishment): Accomplishment {
    this.dbService.db
      .prepare(
        `INSERT INTO accomplishments (
           accomplishment_id, candidate_profile_id, title, category, situation, task, action, result,
           metrics_json, skills_json, company_name, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(accomplishment_id) DO UPDATE SET
           title = excluded.title,
           category = excluded.category,
           situation = excluded.situation,
           task = excluded.task,
           action = excluded.action,
           result = excluded.result,
           metrics_json = excluded.metrics_json,
           skills_json = excluded.skills_json,
           company_name = excluded.company_name,
           updated_at = excluded.updated_at`,
      )
      .run(
        item.accomplishmentId,
        item.candidateProfileId,
        item.title,
        item.category,
        item.situation,
        item.task,
        item.action,
        item.result,
        JSON.stringify(item.metrics),
        JSON.stringify(item.skills),
        item.companyName,
        item.createdAtUtc,
        item.updatedAtUtc,
      );
    return item;
  }

  deleteAccomplishment(id: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM accomplishments WHERE accomplishment_id = ?')
      .run(id);
    return Number(res.changes) > 0;
  }

  // ── Cover Letters ───────────────────────────────────────────────────────────

  listCoverLetters(candidateProfileId?: string): CoverLetterRecord[] {
    const sql = candidateProfileId
      ? 'SELECT * FROM cover_letters WHERE candidate_profile_id = ? ORDER BY updated_at DESC'
      : 'SELECT * FROM cover_letters ORDER BY updated_at DESC';
    const rows = (
      candidateProfileId
        ? this.dbService.db.prepare(sql).all(candidateProfileId)
        : this.dbService.db.prepare(sql).all()
    ) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      coverLetterId: String(r.cover_letter_id),
      candidateProfileId: String(r.candidate_profile_id ?? ''),
      companyName: String(r.company_name),
      jobTitle: String(r.job_title),
      jobDescription: String(r.job_description ?? ''),
      content: String(r.content),
      provider: String(r.provider ?? 'grounded-template'),
      createdAtUtc: String(r.created_at),
      updatedAtUtc: String(r.updated_at),
    }));
  }

  findCoverLetter(id: string): CoverLetterRecord | null {
    return this.listCoverLetters().find((c) => c.coverLetterId === id) ?? null;
  }

  saveCoverLetter(item: CoverLetterRecord): CoverLetterRecord {
    this.dbService.db
      .prepare(
        `INSERT INTO cover_letters (
           cover_letter_id, candidate_profile_id, company_name, job_title, job_description,
           content, provider, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(cover_letter_id) DO UPDATE SET
           company_name = excluded.company_name,
           job_title = excluded.job_title,
           job_description = excluded.job_description,
           content = excluded.content,
           provider = excluded.provider,
           updated_at = excluded.updated_at`,
      )
      .run(
        item.coverLetterId,
        item.candidateProfileId,
        item.companyName,
        item.jobTitle,
        item.jobDescription,
        item.content,
        item.provider,
        item.createdAtUtc,
        item.updatedAtUtc,
      );
    return item;
  }

  deleteCoverLetter(id: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM cover_letters WHERE cover_letter_id = ?')
      .run(id);
    return Number(res.changes) > 0;
  }

  // ── Referrals CRM ───────────────────────────────────────────────────────────

  listReferrals(candidateProfileId?: string): ReferralRecord[] {
    const sql = candidateProfileId
      ? 'SELECT * FROM referrals WHERE candidate_profile_id = ? ORDER BY updated_at DESC'
      : 'SELECT * FROM referrals ORDER BY updated_at DESC';
    const rows = (
      candidateProfileId
        ? this.dbService.db.prepare(sql).all(candidateProfileId)
        : this.dbService.db.prepare(sql).all()
    ) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      referralId: String(r.referral_id),
      candidateProfileId: String(r.candidate_profile_id ?? ''),
      contactName: String(r.contact_name),
      contactEmail: (r.contact_email as string | null) ?? null,
      contactRole: (r.contact_role as string | null) ?? null,
      companyName: String(r.company_name),
      targetRole: String(r.target_role ?? ''),
      status: (String(r.status || 'DRAFTED') as ReferralStatus),
      notes: (r.notes as string | null) ?? null,
      linkedUrl: (r.linked_url as string | null) ?? null,
      createdAtUtc: String(r.created_at),
      updatedAtUtc: String(r.updated_at),
    }));
  }

  findReferral(id: string): ReferralRecord | null {
    return this.listReferrals().find((r) => r.referralId === id) ?? null;
  }

  saveReferral(item: ReferralRecord): ReferralRecord {
    this.dbService.db
      .prepare(
        `INSERT INTO referrals (
           referral_id, candidate_profile_id, contact_name, contact_email, contact_role,
           company_name, target_role, status, notes, linked_url, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(referral_id) DO UPDATE SET
           contact_name = excluded.contact_name,
           contact_email = excluded.contact_email,
           contact_role = excluded.contact_role,
           company_name = excluded.company_name,
           target_role = excluded.target_role,
           status = excluded.status,
           notes = excluded.notes,
           linked_url = excluded.linked_url,
           updated_at = excluded.updated_at`,
      )
      .run(
        item.referralId,
        item.candidateProfileId,
        item.contactName,
        item.contactEmail,
        item.contactRole,
        item.companyName,
        item.targetRole,
        item.status,
        item.notes,
        item.linkedUrl,
        item.createdAtUtc,
        item.updatedAtUtc,
      );
    return item;
  }

  deleteReferral(id: string): boolean {
    const res = this.dbService.db.prepare('DELETE FROM referrals WHERE referral_id = ?').run(id);
    return Number(res.changes) > 0;
  }

  // ── Target Companies ────────────────────────────────────────────────────────

  listTargetCompanies(candidateProfileId?: string): TargetCompanyRecord[] {
    const sql = candidateProfileId
      ? 'SELECT * FROM target_companies WHERE candidate_profile_id = ? ORDER BY tier ASC, company_name ASC'
      : 'SELECT * FROM target_companies ORDER BY tier ASC, company_name ASC';
    const rows = (
      candidateProfileId
        ? this.dbService.db.prepare(sql).all(candidateProfileId)
        : this.dbService.db.prepare(sql).all()
    ) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      targetCompanyId: String(r.target_company_id),
      candidateProfileId: String(r.candidate_profile_id ?? ''),
      companyName: String(r.company_name),
      tier: (String(r.tier || 'TIER_1') as TargetCompanyTier),
      maxApplications: Number(r.max_applications ?? 3),
      careersUrl: (r.careers_url as string | null) ?? null,
      notes: (r.notes as string | null) ?? null,
      createdAtUtc: String(r.created_at),
      updatedAtUtc: String(r.updated_at),
    }));
  }

  findTargetCompany(id: string): TargetCompanyRecord | null {
    return this.listTargetCompanies().find((c) => c.targetCompanyId === id) ?? null;
  }

  saveTargetCompany(item: TargetCompanyRecord): TargetCompanyRecord {
    this.dbService.db
      .prepare(
        `INSERT INTO target_companies (
           target_company_id, candidate_profile_id, company_name, tier, max_applications,
           careers_url, notes, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(target_company_id) DO UPDATE SET
           company_name = excluded.company_name,
           tier = excluded.tier,
           max_applications = excluded.max_applications,
           careers_url = excluded.careers_url,
           notes = excluded.notes,
           updated_at = excluded.updated_at`,
      )
      .run(
        item.targetCompanyId,
        item.candidateProfileId,
        item.companyName,
        item.tier,
        item.maxApplications,
        item.careersUrl,
        item.notes,
        item.createdAtUtc,
        item.updatedAtUtc,
      );
    return item;
  }

  deleteTargetCompany(id: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM target_companies WHERE target_company_id = ?')
      .run(id);
    return Number(res.changes) > 0;
  }

  // ── Markets & Regional Playbooks ────────────────────────────────────────────

  listMarkets(candidateProfileId?: string): MarketTargetRecord[] {
    const sql = candidateProfileId
      ? 'SELECT * FROM market_targets WHERE candidate_profile_id = ? ORDER BY updated_at DESC'
      : 'SELECT * FROM market_targets ORDER BY updated_at DESC';
    const rows = (
      candidateProfileId
        ? this.dbService.db.prepare(sql).all(candidateProfileId)
        : this.dbService.db.prepare(sql).all()
    ) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      marketTargetId: String(r.market_target_id),
      candidateProfileId: String(r.candidate_profile_id ?? ''),
      name: String(r.name),
      regionType: (String(r.region_type || 'DOMESTIC') as MarketRegionType),
      locations: parseJsonArray(r.locations_json as string),
      maxPostingAgeDays: Number(r.max_posting_age_days ?? 30),
      visaNotes: (r.visa_notes as string | null) ?? null,
      notes: (r.notes as string | null) ?? null,
      createdAtUtc: String(r.created_at),
      updatedAtUtc: String(r.updated_at),
    }));
  }

  findMarket(id: string): MarketTargetRecord | null {
    return this.listMarkets().find((m) => m.marketTargetId === id) ?? null;
  }

  saveMarket(item: MarketTargetRecord): MarketTargetRecord {
    this.dbService.db
      .prepare(
        `INSERT INTO market_targets (
           market_target_id, candidate_profile_id, name, region_type, locations_json,
           max_posting_age_days, visa_notes, notes, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(market_target_id) DO UPDATE SET
           name = excluded.name,
           region_type = excluded.region_type,
           locations_json = excluded.locations_json,
           max_posting_age_days = excluded.max_posting_age_days,
           visa_notes = excluded.visa_notes,
           notes = excluded.notes,
           updated_at = excluded.updated_at`,
      )
      .run(
        item.marketTargetId,
        item.candidateProfileId,
        item.name,
        item.regionType,
        JSON.stringify(item.locations),
        item.maxPostingAgeDays,
        item.visaNotes,
        item.notes,
        item.createdAtUtc,
        item.updatedAtUtc,
      );
    return item;
  }

  deleteMarket(id: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM market_targets WHERE market_target_id = ?')
      .run(id);
    return Number(res.changes) > 0;
  }

  // ── Interview Prep Checklist ────────────────────────────────────────────────

  listPrepItems(candidateProfileId?: string): InterviewPrepItem[] {
    const sql = candidateProfileId
      ? 'SELECT * FROM interview_prep_items WHERE candidate_profile_id = ? ORDER BY updated_at DESC'
      : 'SELECT * FROM interview_prep_items ORDER BY updated_at DESC';
    const rows = (
      candidateProfileId
        ? this.dbService.db.prepare(sql).all(candidateProfileId)
        : this.dbService.db.prepare(sql).all()
    ) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      prepItemId: String(r.prep_item_id),
      candidateProfileId: String(r.candidate_profile_id ?? ''),
      category: String(r.category ?? 'Behavioral'),
      topic: String(r.topic),
      companyName: (r.company_name as string | null) ?? null,
      status: (String(r.status || 'TODO') as PrepStatus),
      notes: (r.notes as string | null) ?? null,
      linkedAccomplishmentIds: parseJsonArray(r.linked_accomplishment_ids_json as string),
      createdAtUtc: String(r.created_at),
      updatedAtUtc: String(r.updated_at),
    }));
  }

  findPrepItem(id: string): InterviewPrepItem | null {
    return this.listPrepItems().find((i) => i.prepItemId === id) ?? null;
  }

  savePrepItem(item: InterviewPrepItem): InterviewPrepItem {
    this.dbService.db
      .prepare(
        `INSERT INTO interview_prep_items (
           prep_item_id, candidate_profile_id, category, topic, company_name, status, notes,
           linked_accomplishment_ids_json, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(prep_item_id) DO UPDATE SET
           category = excluded.category,
           topic = excluded.topic,
           company_name = excluded.company_name,
           status = excluded.status,
           notes = excluded.notes,
           linked_accomplishment_ids_json = excluded.linked_accomplishment_ids_json,
           updated_at = excluded.updated_at`,
      )
      .run(
        item.prepItemId,
        item.candidateProfileId,
        item.category,
        item.topic,
        item.companyName,
        item.status,
        item.notes,
        JSON.stringify(item.linkedAccomplishmentIds),
        item.createdAtUtc,
        item.updatedAtUtc,
      );
    return item;
  }

  deletePrepItem(id: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM interview_prep_items WHERE prep_item_id = ?')
      .run(id);
    return Number(res.changes) > 0;
  }

  // ── System Diagnostics ──────────────────────────────────────────────────────

  getDiagnosticsSnapshot(): SystemDiagnosticsSnapshot {
    const db = this.dbService.db;
    let dbSizeBytes = 0;
    if (this.dbService.dbPath !== ':memory:') {
      try {
        dbSizeBytes = statSync(this.dbService.dbPath).size;
      } catch {
        dbSizeBytes = 0;
      }
    }

    const journalRow = db.prepare('PRAGMA journal_mode').get() as { journal_mode?: string } | undefined;
    const monitoredTables = [
      'profiles',
      'resume_files',
      'job_boards',
      'job_listings',
      'ledger_entries',
      'submission_receipts',
      'recall_answers',
      'deferred_jobs',
      'vigil_queue',
      'pilot_runs',
      'outreach_prospects',
      'outreach_drafts',
      'accomplishments',
      'cover_letters',
      'referrals',
      'target_companies',
      'market_targets',
      'interview_prep_items',
    ];

    const tableCounts: Record<string, number> = {};
    for (const table of monitoredTables) {
      const row = db.prepare(`SELECT COUNT(*) as cnt FROM ${table}`).get() as { cnt: number };
      tableCounts[table] = Number(row.cnt ?? 0);
    }

    const deferredRows = db
      .prepare(
        `SELECT deferred_job_id, company_name, job_title, reason, fit_score, deferred_at
         FROM deferred_jobs
         ORDER BY deferred_at DESC
         LIMIT 25`,
      )
      .all() as Array<Record<string, unknown>>;

    const vigilStatusCounts = db
      .prepare('SELECT status, COUNT(*) as cnt FROM vigil_queue GROUP BY status')
      .all() as Array<{ status: string; cnt: number }>;
    const vMap = new Map(vigilStatusCounts.map((r) => [r.status, Number(r.cnt)]));

    const vigilRecent = db
      .prepare(
        `SELECT vigil_queue_item_id, company_name, job_title, status, fit_score, skip_reason, enqueued_at
         FROM vigil_queue
         ORDER BY enqueued_at DESC
         LIMIT 20`,
      )
      .all() as Array<Record<string, unknown>>;

    const pilotRows = db
      .prepare(
        `SELECT pilot_run_id, company_name, job_title, mode, status, fields_filled, started_at, duration_ms, error_message
         FROM pilot_runs
         ORDER BY started_at DESC
         LIMIT 20`,
      )
      .all() as Array<Record<string, unknown>>;

    return {
      dbPath: this.dbService.dbPath,
      dbSizeBytes,
      journalMode: journalRow?.journal_mode ?? 'unknown',
      tableCounts,
      activeLeases: this.dbService.listActiveClaims(),
      deferredJobs: deferredRows.map((r) => ({
        deferredJobId: String(r.deferred_job_id),
        companyName: String(r.company_name),
        jobTitle: String(r.job_title),
        reason: String(r.reason),
        fitScore: r.fit_score != null ? Number(r.fit_score) : null,
        deferredAt: String(r.deferred_at),
      })),
      vigilQueueSummary: {
        pending: vMap.get('PENDING') ?? 0,
        applying: vMap.get('APPLYING') ?? 0,
        applied: vMap.get('APPLIED') ?? 0,
        failed: vMap.get('FAILED') ?? 0,
        skipped: vMap.get('SKIPPED') ?? 0,
        recentItems: vigilRecent.map((r) => ({
          vigilQueueItemId: String(r.vigil_queue_item_id),
          companyName: String(r.company_name),
          jobTitle: String(r.job_title),
          status: String(r.status),
          fitScore: r.fit_score != null ? Number(r.fit_score) : null,
          skipReason: (r.skip_reason as string | null) ?? null,
          enqueuedAt: String(r.enqueued_at),
        })),
      },
      recentPilotRuns: pilotRows.map((r) => ({
        pilotRunId: String(r.pilot_run_id),
        companyName: String(r.company_name),
        jobTitle: String(r.job_title),
        mode: String(r.mode),
        status: String(r.status),
        fieldsFilled: Number(r.fields_filled ?? 0),
        startedAt: String(r.started_at),
        durationMs: r.duration_ms != null ? Number(r.duration_ms) : null,
        errorMessage: (r.error_message as string | null) ?? null,
      })),
      generatedAtUtc: new Date().toISOString(),
    };
  }
}
