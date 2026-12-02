import { ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { SettingsService } from '../../settings/settings.service';
import {
  DiscoverProspectsResult,
  OutreachDraft,
  OutreachRunSummary,
  OutreachSettings,
  OutreachStatus,
  Prospect,
} from '../models/outreach.models';
import { OutreachRepository } from '../repositories/outreach.repository';
import { CandidateContextService } from './candidate-context.service';
import { EmailPersonalizerService } from './email-personalizer.service';
import { GmailOutreachService } from './gmail-outreach.service';
import { ManualProspectInput, ProspectingService } from './prospecting.service';

export interface RunDailyBatchOptions {
  count?: number;
  safeReviewMode?: boolean;
  sendDigest?: boolean;
}

export interface UpdateOutreachSettingsInput {
  enabled?: boolean;
  dailyLimit?: number;
  dailyRunHour?: number;
  safeReviewMode?: boolean;
  sendDigestEmail?: boolean;
  attachResume?: boolean;
}

const SCHEDULER_CHECK_INTERVAL_MS = 15 * 60 * 1000;

@Injectable()
export class OutreachService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutreachService.name);
  private schedulerTimer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly outreachRepository: OutreachRepository,
    private readonly prospectingService: ProspectingService,
    private readonly candidateContextService: CandidateContextService,
    private readonly emailPersonalizerService: EmailPersonalizerService,
    private readonly gmailOutreachService: GmailOutreachService,
    @Optional() private readonly settingsService?: SettingsService,
  ) {}

  onModuleInit(): void {
    this.schedulerTimer = setInterval(() => {
      void this.checkDailySchedule().catch((err) => {
        this.logger.warn(`Daily outreach scheduler check failed: ${(err as Error).message}`);
      });
    }, SCHEDULER_CHECK_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  getSettings(): OutreachSettings {
    return this.outreachRepository.getSettings();
  }

  updateSettings(input: UpdateOutreachSettingsInput): OutreachSettings {
    const current = this.outreachRepository.getSettings();
    const updated: OutreachSettings = {
      ...current,
      ...(input.enabled !== undefined && { enabled: input.enabled }),
      ...(input.dailyLimit !== undefined && { dailyLimit: Math.max(1, Math.min(50, input.dailyLimit)) }),
      ...(input.dailyRunHour !== undefined && { dailyRunHour: Math.max(0, Math.min(23, input.dailyRunHour)) }),
      ...(input.safeReviewMode !== undefined && { safeReviewMode: input.safeReviewMode }),
      ...(input.sendDigestEmail !== undefined && { sendDigestEmail: input.sendDigestEmail }),
      ...(input.attachResume !== undefined && { attachResume: input.attachResume }),
      updatedAtUtc: new Date().toISOString(),
    };
    return this.outreachRepository.saveSettings(updated);
  }

  getStatus(): OutreachStatus {
    const settings = this.outreachRepository.getSettings();
    const prospects = this.outreachRepository.listProspects();
    const drafts = this.outreachRepository.listDrafts();
    const todayPrefix = this.todayLocalDate();
    const draftsToday = drafts.filter(
      (d) => d.status !== 'FAILED' && this.toLocalDate(new Date(d.createdAtUtc)) === todayPrefix,
    ).length;

    const creds = this.gmailOutreachService.getCredentials();
    const resolved = this.settingsService?.getResolvedSettings();

    return {
      gmailConfigured: this.gmailOutreachService.isConfigured(),
      gmailUser: creds.user || null,
      exploriumConfigured: Boolean(resolved?.explorium.exploriumApiKey || process.env.EXPLORIUM_API_KEY?.trim()),
      anthropicApiConfigured: Boolean(resolved?.llm.anthropicApiKey || process.env.ANTHROPIC_API_KEY?.trim()),
      claudeCliAvailable: this.emailPersonalizerService.isClaudeCliAvailable(),
      running: this.running,
      totalProspects: prospects.length,
      newProspects: prospects.filter((p) => p.status === 'NEW').length,
      totalDrafts: drafts.length,
      draftsToday,
      settings,
    };
  }

  listProspects(): Prospect[] {
    return this.outreachRepository.listProspects();
  }

  listDrafts(): OutreachDraft[] {
    return this.outreachRepository.listDrafts();
  }

  async discoverProspects(): Promise<DiscoverProspectsResult> {
    const result = await this.prospectingService.discover();
    await this.outreachRepository.flushNow();
    return result;
  }

  async importProspects(input: { csv?: string; prospects?: ManualProspectInput[] }) {
    const imported: Prospect[] = [];
    let importedCount = 0;

    if (input.csv?.trim()) {
      const res = this.prospectingService.importCsv(input.csv);
      importedCount += res.importedCount;
      imported.push(...res.prospects);
    }

    if (input.prospects?.length) {
      const res = this.prospectingService.importManualProspects(input.prospects, 'MANUAL');
      importedCount += res.importedCount;
      imported.push(...res.prospects);
    }

    await this.outreachRepository.flushNow();
    return { importedCount, prospects: imported };
  }

  async runDailyBatch(options: RunDailyBatchOptions = {}): Promise<OutreachRunSummary> {
    if (this.running) {
      throw new ConflictException('An outreach batch is already running');
    }

    this.running = true;
    const runAtUtc = new Date().toISOString();

    try {
      const settings = this.outreachRepository.getSettings();
      const targetCount = Math.max(1, Math.min(50, options.count ?? settings.dailyLimit));
      const safeReviewMode = options.safeReviewMode ?? settings.safeReviewMode;
      const sendDigest = options.sendDigest ?? settings.sendDigestEmail;

      let discoveredCount = 0;
      let availableNew = this.getEligibleNewProspects();
      if (availableNew.length < targetCount) {
        const discovery = await this.prospectingService.discover();
        discoveredCount = discovery.discoveredCount;
        availableNew = this.getEligibleNewProspects();
      }

      const selected = this.selectDiverseProspects(availableNew, targetCount);
      if (selected.length === 0) {
        throw new Error('No eligible prospects found to draft emails for.');
      }

      const candidate = await this.candidateContextService.getContext();
      const personalized = await this.emailPersonalizerService.personalizeBatch(selected, candidate);
      const emailByProspectId = new Map(personalized.map((e) => [e.prospectId, e]));

      const gmailRequests = selected.map((prospect) => {
        const gen = emailByProspectId.get(prospect.prospectId)!;
        return {
          prospect,
          subject: gen.subject,
          body: gen.body,
          safeReviewMode,
          attachResume: settings.attachResume,
          resumeAbsolutePath: candidate.resumeAbsolutePath,
          senderName: candidate.fullName,
          resumeAttachmentFilename: candidate.resumeAttachmentFilename,
        };
      });

      const appendResults = await this.gmailOutreachService.appendDraftsToGmail(gmailRequests);

      const createdDrafts: OutreachDraft[] = [];
      let draftedCount = 0;
      let failedCount = 0;

      for (let i = 0; i < selected.length; i++) {
        const prospect = selected[i]!;
        const gen = emailByProspectId.get(prospect.prospectId)!;
        const appendRes = appendResults[i]!;

        const draft: OutreachDraft = {
          draftId: `drf_${randomUUID().slice(0, 12)}`,
          prospectId: prospect.prospectId,
          prospectName: prospect.name,
          prospectEmail: prospect.email,
          prospectTitle: prospect.title,
          companyName: prospect.companyName,
          roleHiringFor: prospect.roleHiringFor,
          sourceUrl: prospect.sourceUrl,
          subject: gen.subject,
          body: gen.body,
          llmProvider: gen.llmProvider,
          deliveredTo: appendRes.res.deliveredTo,
          safeReviewMode,
          resumeAttached: appendRes.res.resumeAttached,
          status: appendRes.ok ? (safeReviewMode ? 'DRAFTED_SAFE' : 'DRAFTED_LIVE') : 'FAILED',
          errorMessage: appendRes.ok ? null : appendRes.error,
          createdAtUtc: new Date().toISOString(),
        };

        this.outreachRepository.saveDraft(draft);
        createdDrafts.push(draft);

        if (appendRes.ok) {
          draftedCount++;
          this.outreachRepository.updateProspect({ ...prospect, status: 'DRAFTED' });
        } else {
          failedCount++;
        }
      }

      const summary: OutreachRunSummary = {
        runAtUtc,
        discoveredCount,
        draftedCount,
        failedCount,
        safeReviewMode,
        digestSent: false,
        digestError: null,
        drafts: createdDrafts,
      };

      if (sendDigest && draftedCount > 0) {
        try {
          await this.gmailOutreachService.sendDailyDigestEmail(summary);
          summary.digestSent = true;
        } catch (err) {
          summary.digestError = (err as Error).message;
          this.logger.warn(`Failed to send outreach digest email: ${summary.digestError}`);
        }
      }

      this.outreachRepository.saveSettings({
        ...this.outreachRepository.getSettings(),
        lastRunDateLocal: this.todayLocalDate(),
        lastRunAtUtc: runAtUtc,
      });
      await this.outreachRepository.flushNow();

      this.logger.log(
        `Outreach run complete: drafted=${draftedCount}, failed=${failedCount}, safeMode=${safeReviewMode}, digestSent=${summary.digestSent}`,
      );

      return summary;
    } finally {
      this.running = false;
    }
  }

  skipProspect(prospectId: string): Prospect {
    const prospect = this.outreachRepository.findProspectById(prospectId);
    if (!prospect) throw new NotFoundException(`Prospect ${prospectId} not found`);
    return this.outreachRepository.updateProspect({ ...prospect, status: 'SKIPPED' });
  }

  async promoteDraftToLive(draftId: string): Promise<OutreachDraft> {
    const [updated] = await this.promoteDraftsToLive([draftId]);
    return updated!;
  }

  async promoteDraftsToLive(draftIds: string[]): Promise<OutreachDraft[]> {
    if (draftIds.length === 0) return [];

    const candidate = await this.candidateContextService.getContext();
    const settings = this.outreachRepository.getSettings();

    const items = draftIds.map((draftId) => {
      const existing = this.outreachRepository.findDraftById(draftId);
      if (!existing) throw new NotFoundException(`OutreachDraft ${draftId} not found`);
      const prospect =
        this.outreachRepository.findProspectById(existing.prospectId) ??
        ({
          prospectId: existing.prospectId,
          name: existing.prospectName,
          firstName: existing.prospectName.split(' ')[0] ?? 'there',
          email: existing.prospectEmail,
          title: existing.prospectTitle,
          companyName: existing.companyName,
          companyUrl: null,
          roleHiringFor: existing.roleHiringFor,
          locationText: '',
          techStack: [],
          contextSnippet: '',
          source: 'MANUAL',
          sourceUrl: existing.sourceUrl,
          matchScore: 80,
          status: 'DRAFTED',
          discoveredAtUtc: existing.createdAtUtc,
        } satisfies Prospect);

      return {
        existing,
        request: {
          prospect,
          subject: existing.subject,
          body: existing.body,
          safeReviewMode: false,
          attachResume: settings.attachResume,
          resumeAbsolutePath: candidate.resumeAbsolutePath,
          senderName: candidate.fullName,
          resumeAttachmentFilename: candidate.resumeAttachmentFilename,
        },
      };
    });

    const appendResults = await this.gmailOutreachService.appendDraftsToGmail(items.map((i) => i.request));
    const updatedDrafts: OutreachDraft[] = [];

    for (let i = 0; i < items.length; i++) {
      const { existing } = items[i]!;
      const res = appendResults[i]!;
      if (!res?.ok) {
        const failed: OutreachDraft = {
          ...existing,
          errorMessage: res && !res.ok ? res.error : 'Failed to create live Gmail draft',
        };
        this.outreachRepository.saveDraft(failed);
        throw new Error(failed.errorMessage ?? 'Failed to create live Gmail draft');
      }

      const updated: OutreachDraft = {
        ...existing,
        deliveredTo: res.res.deliveredTo,
        safeReviewMode: false,
        resumeAttached: res.res.resumeAttached,
        status: 'DRAFTED_LIVE',
        errorMessage: null,
      };
      this.outreachRepository.saveDraft(updated);
      updatedDrafts.push(updated);
    }

    await this.outreachRepository.flushNow();
    return updatedDrafts;
  }

  private async checkDailySchedule(): Promise<void> {
    if (this.running || !this.gmailOutreachService.isConfigured()) return;
    const settings = this.outreachRepository.getSettings();
    if (!settings.enabled) return;

    const now = new Date();
    const today = this.toLocalDate(now);
    if (settings.lastRunDateLocal === today) return;
    if (now.getHours() < settings.dailyRunHour) return;

    this.logger.log(`Triggering scheduled daily outreach batch (${settings.dailyLimit} drafts)...`);
    await this.runDailyBatch();
  }

  private getEligibleNewProspects(): Prospect[] {
    return this.outreachRepository
      .listProspects()
      .filter((p) => p.status === 'NEW' && !this.outreachRepository.hasDraftedEmail(p.email));
  }

  private selectDiverseProspects(candidates: Prospect[], count: number): Prospect[] {
    const selected: Prospect[] = [];
    const overflow: Prospect[] = [];
    const perCompany = new Map<string, number>();

    for (const p of candidates) {
      const companyKey = p.companyName.trim().toLowerCase();
      const seen = perCompany.get(companyKey) ?? 0;
      if (seen < 2) {
        selected.push(p);
        perCompany.set(companyKey, seen + 1);
        if (selected.length >= count) return selected;
      } else {
        overflow.push(p);
      }
    }

    for (const p of overflow) {
      selected.push(p);
      if (selected.length >= count) break;
    }

    return selected;
  }

  private todayLocalDate(): string {
    return this.toLocalDate(new Date());
  }

  private toLocalDate(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
