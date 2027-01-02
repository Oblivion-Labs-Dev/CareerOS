import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { rename, writeFile } from 'fs/promises';
import { join } from 'path';
import { DeferredJob } from '../models/deferred-job.model';

const DATA_PATH = join(process.cwd(), 'data', 'deferred.json');

@Injectable()
export class DeferredJobRepository implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DeferredJobRepository.name);
  private jobs: DeferredJob[] = [];

  // Debounced async persistence — a single launch can defer hundreds of capped jobs;
  // a synchronous write per record would block the event loop (see ScoutRepository).
  private writeTimer: NodeJS.Timeout | null = null;
  private writePending = false;
  private writing: Promise<void> = Promise.resolve();

  onModuleInit() {
    const dir = join(process.cwd(), 'data');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    if (existsSync(DATA_PATH)) {
      try {
        const raw = JSON.parse(readFileSync(DATA_PATH, 'utf-8')) as DeferredJob[];
        this.jobs = raw.map((j) => ({
          ...j,
          nextEligibleAtUtc: j.nextEligibleAtUtc ? new Date(j.nextEligibleAtUtc) : null,
          deferredAtUtc: new Date(j.deferredAtUtc),
        }));
        this.logger.log(`Loaded ${this.jobs.length} deferred jobs from disk`);
      } catch {
        this.logger.warn('Failed to parse deferred.json — starting fresh');
        this.jobs = [];
      }
    }
  }

  private persist(): void {
    this.writePending = true;
    if (this.writeTimer) return;
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      void this.flush();
    }, 400);
  }

  private async flush(): Promise<void> {
    if (!this.writePending) return;
    this.writePending = false;
    this.writing = (async () => {
      try {
        const tmp = `${DATA_PATH}.tmp`;
        await writeFile(tmp, JSON.stringify(this.jobs), 'utf-8');
        await rename(tmp, DATA_PATH);
      } catch (err) {
        this.writePending = true;
        this.logger.warn(`Failed to persist deferred jobs: ${(err as Error).message}`);
      }
    })();
    await this.writing;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    await this.writing;
    await this.flush();
  }

  save(job: DeferredJob): void {
    const idx = this.jobs.findIndex((j) => j.deferredJobId === job.deferredJobId);
    if (idx >= 0) this.jobs[idx] = job;
    else this.jobs.push(job);
    this.persist();
  }

  findAll(): DeferredJob[] {
    return [...this.jobs];
  }

  delete(deferredJobId: string): boolean {
    const before = this.jobs.length;
    this.jobs = this.jobs.filter((j) => j.deferredJobId !== deferredJobId);
    const removed = this.jobs.length < before;
    if (removed) this.persist();
    return removed;
  }

  clearAll(): void {
    this.jobs = [];
    this.persist();
  }
}
