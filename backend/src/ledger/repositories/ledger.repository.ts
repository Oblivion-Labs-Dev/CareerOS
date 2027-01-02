import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { rename, writeFile } from 'fs/promises';
import { join } from 'path';
import { ApplicationLifecycleStage } from '../enums/ledger.enums';
import { ApplicationTrackerEntry } from '../models/application-tracker-entry.model';
import { StageTransition } from '../models/stage-transition.model';

// Persist ledger to disk so entries survive server restarts.
// This prevents re-applying to the same jobs after restart.
const LEDGER_DIR = join(process.cwd(), 'data');
const LEDGER_FILE = join(LEDGER_DIR, 'ledger.json');

@Injectable()
export class LedgerRepository implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LedgerRepository.name);
  private readonly entries = new Map<string, ApplicationTrackerEntry>();
  private readonly transitions: StageTransition[] = [];

  // Debounced async persistence — see ScoutRepository for rationale. Avoids
  // blocking synchronous writes of the whole file on every mutation.
  private writeTimer: NodeJS.Timeout | null = null;
  private writePending = false;
  private writing: Promise<void> = Promise.resolve();

  onModuleInit(): void {
    this.loadFromDisk();
  }

  saveEntry(entry: ApplicationTrackerEntry): ApplicationTrackerEntry {
    this.entries.set(entry.applicationTrackerEntryId, { ...entry });
    this.persistToDisk();
    return { ...entry };
  }

  findEntryById(id: string): ApplicationTrackerEntry | undefined {
    const e = this.entries.get(id);
    return e ? { ...e } : undefined;
  }

  findEntryByJob(candidateProfileId: string, jobListingId: string): ApplicationTrackerEntry | undefined {
    for (const entry of this.entries.values()) {
      if (entry.candidateProfileId === candidateProfileId && entry.jobListingId === jobListingId) {
        return { ...entry };
      }
    }
    return undefined;
  }

  // Secondary dedup key: boards refresh generates new jobListingIds for the same URL,
  // so we also check by applyUrl to prevent re-applying after a restart.
  findEntryByApplyUrl(candidateProfileId: string, applyUrl: string): ApplicationTrackerEntry | undefined {
    const normalizedUrl = (applyUrl ?? '').trim().split('?')[0].toLowerCase().replace(/\/$/, '');
    if (!normalizedUrl) return undefined;
    for (const entry of this.entries.values()) {
      if (entry.candidateProfileId !== candidateProfileId) continue;
      const entryUrl = (entry.applyUrl ?? '').trim().split('?')[0].toLowerCase().replace(/\/$/, '');
      if (entryUrl && entryUrl === normalizedUrl) return { ...entry };
    }
    return undefined;
  }

  findAllEntries(candidateProfileId?: string): ApplicationTrackerEntry[] {
    const all = Array.from(this.entries.values()).map((e) => ({ ...e }));
    return candidateProfileId ? all.filter((e) => e.candidateProfileId === candidateProfileId) : all;
  }

  saveTransition(transition: StageTransition): StageTransition {
    this.transitions.push({ ...transition });
    this.persistToDisk();
    return { ...transition };
  }

  findTransitionsByEntry(applicationTrackerEntryId: string): StageTransition[] {
    return this.transitions
      .filter((t) => t.applicationTrackerEntryId === applicationTrackerEntryId)
      .map((t) => ({ ...t }));
  }

  deleteEntry(applicationTrackerEntryId: string): boolean {
    const existed = this.entries.delete(applicationTrackerEntryId);
    if (existed) {
      // Drop this entry's transition history too so it doesn't linger.
      for (let i = this.transitions.length - 1; i >= 0; i--) {
        if (this.transitions[i].applicationTrackerEntryId === applicationTrackerEntryId) {
          this.transitions.splice(i, 1);
        }
      }
      this.persistToDisk();
    }
    return existed;
  }

  clearAll(): void {
    this.entries.clear();
    this.transitions.length = 0;
    this.persistToDisk();
  }

  // ── Persistence ───────────────────────────────────────────────────────────

  private loadFromDisk(): void {
    try {
      if (!existsSync(LEDGER_FILE)) {
        this.logger.log('No ledger file found — starting fresh');
        return;
      }
      const raw = readFileSync(LEDGER_FILE, 'utf8');
      const data = JSON.parse(raw) as { entries: ApplicationTrackerEntry[]; transitions: StageTransition[] };
      (data.entries ?? []).forEach((e) => this.entries.set(e.applicationTrackerEntryId, e));
      (data.transitions ?? []).forEach((t) => this.transitions.push(t));

      // Clean up orphaned in-flight states from previous process crashes/restarts
      let migratedApplying = 0;
      let droppedQueued = 0;
      for (const [id, entry] of this.entries) {
        if (entry.currentLifecycleStage === ApplicationLifecycleStage.Applying) {
          this.entries.set(id, {
            ...entry,
            currentLifecycleStage: ApplicationLifecycleStage.SubmissionUnknown,
            stageLastUpdatedAtUtc: new Date(),
          });
          migratedApplying++;
        } else if (entry.currentLifecycleStage === ApplicationLifecycleStage.Queued) {
          this.entries.delete(id);
          droppedQueued++;
        }
      }
      if (migratedApplying > 0 || droppedQueued > 0) {
        this.logger.log(
          `Cleaned ghost ledger entries on startup: ${migratedApplying} APPLYING→SUBMISSION_UNKNOWN, ${droppedQueued} stale QUEUED removed`,
        );
        this.persistToDisk();
      }

      this.logger.log(`Ledger loaded from disk: ${this.entries.size} entries, ${this.transitions.length} transitions`);
    } catch (err) {
      this.logger.warn(`Failed to load ledger from disk: ${(err as Error).message}`);
    }
  }

  // Coalesce rapid mutations into one async write ~500ms after the last change.
  private persistToDisk(): void {
    this.writePending = true;
    if (this.writeTimer) return;
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      void this.flush();
    }, 500);
  }

  // Async atomic write (temp file + rename) with compact JSON.
  private async flush(): Promise<void> {
    if (!this.writePending) return;
    this.writePending = false;
    this.writing = (async () => {
      try {
        mkdirSync(LEDGER_DIR, { recursive: true });
        const data = {
          entries: Array.from(this.entries.values()),
          transitions: this.transitions,
        };
        const tmp = `${LEDGER_FILE}.tmp`;
        await writeFile(tmp, JSON.stringify(data), 'utf8');
        await rename(tmp, LEDGER_FILE);
      } catch (err) {
        this.writePending = true; // retry on next persist
        this.logger.warn(`Failed to persist ledger to disk: ${(err as Error).message}`);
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
}
