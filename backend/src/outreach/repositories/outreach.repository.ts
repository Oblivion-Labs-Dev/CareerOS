import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { rename, writeFile } from 'fs/promises';
import { join } from 'path';
import { OutreachDraft, OutreachSettings, Prospect } from '../models/outreach.models';

interface PersistedOutreachState {
  settings: OutreachSettings;
  prospects: Prospect[];
  drafts: OutreachDraft[];
}

const DATA_DIR = join(process.cwd(), 'data');
const OUTREACH_FILE = join(DATA_DIR, 'outreach.json');

function defaultSettings(): OutreachSettings {
  return {
    enabled: true,
    dailyLimit: 20,
    dailyRunHour: 9,
    safeReviewMode: true,
    sendDigestEmail: true,
    attachResume: true,
    lastRunDateLocal: null,
    lastRunAtUtc: null,
    updatedAtUtc: new Date().toISOString(),
  };
}

@Injectable()
export class OutreachRepository implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutreachRepository.name);
  private settings: OutreachSettings = defaultSettings();
  private readonly prospects = new Map<string, Prospect>();
  private readonly prospectIdsByEmail = new Map<string, string>();
  private readonly drafts = new Map<string, OutreachDraft>();

  private writeTimer: NodeJS.Timeout | null = null;
  private writePending = false;
  private writing: Promise<void> = Promise.resolve();

  onModuleInit(): void {
    this.loadFromDisk();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    await this.writing;
    await this.flush();
  }

  getSettings(): OutreachSettings {
    return { ...this.settings };
  }

  saveSettings(settings: OutreachSettings): OutreachSettings {
    this.settings = { ...settings, updatedAtUtc: new Date().toISOString() };
    this.persistToDisk();
    return this.getSettings();
  }

  listProspects(): Prospect[] {
    return [...this.prospects.values()].sort((a, b) => b.matchScore - a.matchScore);
  }

  findProspectById(prospectId: string): Prospect | null {
    return this.prospects.get(prospectId) ?? null;
  }

  findProspectByEmail(email: string): Prospect | null {
    const id = this.prospectIdsByEmail.get(email.trim().toLowerCase());
    return id ? this.prospects.get(id) ?? null : null;
  }

  upsertProspect(prospect: Prospect): { prospect: Prospect; created: boolean } {
    const emailKey = prospect.email.trim().toLowerCase();
    const existingId = this.prospectIdsByEmail.get(emailKey);
    if (existingId) {
      const existing = this.prospects.get(existingId)!;
      const merged: Prospect = {
        ...existing,
        // Keep existing status so already-drafted prospects aren't re-queued
        name: existing.name.includes('Team') && !prospect.name.includes('Team') ? prospect.name : existing.name,
        firstName:
          existing.firstName === 'there' && prospect.firstName !== 'there' ? prospect.firstName : existing.firstName,
        matchScore: Math.max(existing.matchScore, prospect.matchScore),
        techStack: [...new Set([...existing.techStack, ...prospect.techStack])],
      };
      this.prospects.set(existing.prospectId, merged);
      this.persistToDisk();
      return { prospect: merged, created: false };
    }

    this.prospects.set(prospect.prospectId, prospect);
    this.prospectIdsByEmail.set(emailKey, prospect.prospectId);
    this.persistToDisk();
    return { prospect, created: true };
  }

  updateProspect(prospect: Prospect): Prospect {
    this.prospects.set(prospect.prospectId, prospect);
    this.prospectIdsByEmail.set(prospect.email.trim().toLowerCase(), prospect.prospectId);
    this.persistToDisk();
    return prospect;
  }

  listDrafts(): OutreachDraft[] {
    return [...this.drafts.values()].sort(
      (a, b) => new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime(),
    );
  }

  findDraftById(draftId: string): OutreachDraft | null {
    return this.drafts.get(draftId) ?? null;
  }

  saveDraft(draft: OutreachDraft): OutreachDraft {
    this.drafts.set(draft.draftId, draft);
    this.persistToDisk();
    return draft;
  }

  hasDraftedEmail(email: string): boolean {
    const norm = email.trim().toLowerCase();
    for (const d of this.drafts.values()) {
      if (d.prospectEmail.trim().toLowerCase() === norm && d.status !== 'FAILED') {
        return true;
      }
    }
    return false;
  }

  private loadFromDisk(): void {
    try {
      if (!existsSync(OUTREACH_FILE)) return;
      const raw = readFileSync(OUTREACH_FILE, 'utf8');
      const data = JSON.parse(raw) as Partial<PersistedOutreachState>;
      if (data.settings) {
        this.settings = { ...defaultSettings(), ...data.settings };
      }
      for (const p of data.prospects ?? []) {
        this.prospects.set(p.prospectId, p);
        if (p.email) {
          this.prospectIdsByEmail.set(p.email.trim().toLowerCase(), p.prospectId);
        }
      }
      for (const d of data.drafts ?? []) {
        this.drafts.set(d.draftId, d);
      }
      this.logger.log(
        `Outreach loaded from disk: ${this.prospects.size} prospects, ${this.drafts.size} drafts`,
      );
    } catch (err) {
      this.logger.warn(`Failed to load outreach from disk: ${(err as Error).message}`);
    }
  }

  private persistToDisk(): void {
    this.writePending = true;
    if (this.writeTimer) return;
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      void this.flush();
    }, 500);
  }

  private async flush(): Promise<void> {
    if (!this.writePending) return;
    this.writePending = false;
    this.writing = (async () => {
      try {
        mkdirSync(DATA_DIR, { recursive: true });
        const payload: PersistedOutreachState = {
          settings: this.settings,
          prospects: Array.from(this.prospects.values()),
          drafts: Array.from(this.drafts.values()),
        };
        const tmp = `${OUTREACH_FILE}.tmp`;
        await writeFile(tmp, JSON.stringify(payload), 'utf8');
        await rename(tmp, OUTREACH_FILE);
      } catch (err) {
        this.writePending = true;
        this.logger.warn(`Failed to persist outreach to disk: ${(err as Error).message}`);
      }
    })();
    await this.writing;
  }

  async flushNow(): Promise<void> {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    this.writePending = true;
    await this.writing;
    await this.flush();
  }
}
