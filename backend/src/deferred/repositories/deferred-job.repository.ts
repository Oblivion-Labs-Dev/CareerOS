import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { DeferredJob, DeferredReason } from '../models/deferred-job.model';

interface DeferredRow {
  deferred_job_id: string;
  candidate_profile_id: string;
  job_listing_id: string;
  company_name: string;
  job_title: string;
  apply_url: string;
  fit_score: number | null;
  reason: string;
  cap_detail: string | null;
  next_eligible_at: string | null;
  deferred_at: string;
}

function mapDeferred(row: DeferredRow): DeferredJob {
  return {
    deferredJobId: row.deferred_job_id,
    candidateProfileId: row.candidate_profile_id,
    jobListingId: row.job_listing_id,
    companyName: row.company_name,
    jobTitle: row.job_title,
    applyUrl: row.apply_url,
    fitScore: row.fit_score,
    reason: row.reason as DeferredReason,
    capDetail: row.cap_detail,
    nextEligibleAtUtc: row.next_eligible_at ? new Date(row.next_eligible_at) : null,
    deferredAtUtc: new Date(row.deferred_at),
  };
}

@Injectable()
export class DeferredJobRepository {
  constructor(private readonly dbService: DatabaseService) {}

  save(job: DeferredJob): void {
    this.dbService.db
      .prepare(
        `INSERT INTO deferred_jobs (
           deferred_job_id, candidate_profile_id, job_listing_id, company_name, job_title,
           apply_url, fit_score, reason, cap_detail, next_eligible_at, deferred_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(deferred_job_id) DO UPDATE SET
           reason = excluded.reason,
           cap_detail = excluded.cap_detail,
           next_eligible_at = excluded.next_eligible_at,
           deferred_at = excluded.deferred_at`,
      )
      .run(
        job.deferredJobId,
        job.candidateProfileId,
        job.jobListingId,
        job.companyName,
        job.jobTitle,
        job.applyUrl,
        job.fitScore ?? null,
        job.reason,
        job.capDetail ?? null,
        job.nextEligibleAtUtc ? job.nextEligibleAtUtc.toISOString() : null,
        job.deferredAtUtc.toISOString(),
      );
  }

  findAll(): DeferredJob[] {
    const rows = this.dbService.db
      .prepare('SELECT * FROM deferred_jobs ORDER BY deferred_at DESC')
      .all() as unknown as DeferredRow[];
    return rows.map(mapDeferred);
  }

  delete(deferredJobId: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM deferred_jobs WHERE deferred_job_id = ?')
      .run(deferredJobId);
    return Number(res.changes) > 0;
  }

  clearAll(): void {
    this.dbService.db.prepare('DELETE FROM deferred_jobs').run();
  }
}
