import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { OutreachDraft, OutreachSettings, Prospect } from '../models/outreach.models';

const OUTREACH_SETTINGS_KEY = 'outreach_settings';

function defaultSettings(): OutreachSettings {
  return {
    enabled: false,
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
export class OutreachRepository {
  constructor(private readonly dbService: DatabaseService) {}

  async flushNow(): Promise<void> {
    // SQLite writes are already durable
  }

  getSettings(): OutreachSettings {
    const saved = this.dbService.getSetting<Partial<OutreachSettings>>(OUTREACH_SETTINGS_KEY);
    return { ...defaultSettings(), ...(saved ?? {}) };
  }

  saveSettings(settings: OutreachSettings): OutreachSettings {
    const updated: OutreachSettings = { ...settings, updatedAtUtc: new Date().toISOString() };
    this.dbService.setSetting(OUTREACH_SETTINGS_KEY, updated);
    return updated;
  }

  listProspects(): Prospect[] {
    const rows = this.dbService.db
      .prepare('SELECT payload_json FROM outreach_prospects ORDER BY match_score DESC, discovered_at DESC')
      .all() as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as Prospect);
  }

  findProspectById(prospectId: string): Prospect | null {
    const row = this.dbService.db
      .prepare('SELECT payload_json FROM outreach_prospects WHERE prospect_id = ?')
      .get(prospectId) as { payload_json: string } | undefined;
    return row ? (JSON.parse(row.payload_json) as Prospect) : null;
  }

  findProspectByEmail(email: string): Prospect | null {
    const row = this.dbService.db
      .prepare('SELECT payload_json FROM outreach_prospects WHERE email = ?')
      .get(email.trim().toLowerCase()) as { payload_json: string } | undefined;
    return row ? (JSON.parse(row.payload_json) as Prospect) : null;
  }

  upsertProspect(prospect: Prospect): { prospect: Prospect; created: boolean } {
    const emailKey = prospect.email.trim().toLowerCase();
    const existing = this.findProspectByEmail(emailKey);
    if (existing) {
      const merged: Prospect = {
        ...existing,
        name: existing.name.includes('Team') && !prospect.name.includes('Team') ? prospect.name : existing.name,
        firstName:
          existing.firstName === 'there' && prospect.firstName !== 'there' ? prospect.firstName : existing.firstName,
        matchScore: Math.max(existing.matchScore, prospect.matchScore),
        techStack: [...new Set([...existing.techStack, ...prospect.techStack])],
      };
      this.updateProspect(merged);
      return { prospect: merged, created: false };
    }

    this.dbService.db
      .prepare(
        `INSERT INTO outreach_prospects (prospect_id, email, payload_json, match_score, discovered_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        prospect.prospectId,
        emailKey,
        JSON.stringify(prospect),
        prospect.matchScore,
        prospect.discoveredAtUtc,
      );
    return { prospect, created: true };
  }

  updateProspect(prospect: Prospect): Prospect {
    this.dbService.db
      .prepare(
        `UPDATE outreach_prospects
         SET payload_json = ?, match_score = ?
         WHERE prospect_id = ?`,
      )
      .run(JSON.stringify(prospect), prospect.matchScore, prospect.prospectId);
    return prospect;
  }

  listDrafts(): OutreachDraft[] {
    const rows = this.dbService.db
      .prepare('SELECT payload_json FROM outreach_drafts ORDER BY created_at DESC')
      .all() as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as OutreachDraft);
  }

  findDraftById(draftId: string): OutreachDraft | null {
    const row = this.dbService.db
      .prepare('SELECT payload_json FROM outreach_drafts WHERE draft_id = ?')
      .get(draftId) as { payload_json: string } | undefined;
    return row ? (JSON.parse(row.payload_json) as OutreachDraft) : null;
  }

  saveDraft(draft: OutreachDraft): OutreachDraft {
    this.dbService.db
      .prepare(
        `INSERT INTO outreach_drafts (draft_id, prospect_id, prospect_email, status, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(draft_id) DO UPDATE SET
           status = excluded.status,
           payload_json = excluded.payload_json`,
      )
      .run(
        draft.draftId,
        draft.prospectId,
        draft.prospectEmail.trim().toLowerCase(),
        draft.status,
        JSON.stringify(draft),
        draft.createdAtUtc,
      );
    return draft;
  }

  hasDraftedEmail(email: string): boolean {
    const row = this.dbService.db
      .prepare(
        `SELECT 1 FROM outreach_drafts WHERE prospect_email = ? AND status != 'FAILED' LIMIT 1`,
      )
      .get(email.trim().toLowerCase());
    return Boolean(row);
  }
}
