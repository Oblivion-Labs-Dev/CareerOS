import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DeferredJob, DeferredReason } from '../models/deferred-job.model';
import { DeferredJobRepository } from '../repositories/deferred-job.repository';

export interface RecordDeferInput {
  candidateProfileId: string;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  fitScore: number | null;
  reason: DeferredReason;
  capDetail: string | null;
  nextEligibleAtUtc: Date | null;
}

@Injectable()
export class DeferredJobService {
  constructor(private readonly repo: DeferredJobRepository) {}

  record(input: RecordDeferInput): DeferredJob {
    const job: DeferredJob = {
      deferredJobId: randomUUID(),
      ...input,
      deferredAtUtc: new Date(),
    };
    this.repo.save(job);
    return job;
  }

  listAll(): DeferredJob[] {
    return this.repo.findAll();
  }

  remove(deferredJobId: string): boolean {
    return this.repo.delete(deferredJobId);
  }

  clearAll(): void {
    this.repo.clearAll();
  }
}
