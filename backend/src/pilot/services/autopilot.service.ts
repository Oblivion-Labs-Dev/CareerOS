import { BadRequestException, ConflictException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { CompassService } from '../../compass/services/compass.service';
import { DeferredJobService } from '../../deferred/services/deferred-job.service';
import { DeferredReason } from '../../deferred/models/deferred-job.model';
import { ApplicationLifecycleStage } from '../../ledger/enums/ledger.enums';
import { EmailSyncService } from '../../ledger/services/email-sync.service';
import { LedgerService } from '../../ledger/services/ledger.service';
import { ScoutService } from '../../scout/services/scout.service';
import { VigilService } from '../../vigil/services/vigil.service';
import { AutopilotState } from '../enums/autopilot.enums';
import { StartAutopilotInput } from '../interfaces/start-autopilot.interface';
import { AutopilotStatus, DailyCampaignPhase, DailyCampaignStatus } from '../models/autopilot-status.model';
import { isBlocklistedCompany, isSeniorRole } from '../config/blocklist.config';
import { PilotService } from './pilot.service';

// Rolling-window company cap: max 1/day, 2/week, 4/month per company to guarantee broad company diversity.
const CAP_TIERS: Array<{ label: string; limit: number; windowDays: number }> = [
  { label: 'day',   limit: 1, windowDays: 1  },
  { label: 'week',  limit: 2, windowDays: 7  },
  { label: 'month', limit: 4, windowDays: 30 },
];

const CONFIRMED_APPLIED_STAGES = new Set<ApplicationLifecycleStage>([
  ApplicationLifecycleStage.Submitted,
  ApplicationLifecycleStage.AcknowledgedByEmployer,
  ApplicationLifecycleStage.InterviewScheduled,
  ApplicationLifecycleStage.OfferReceived,
  ApplicationLifecycleStage.Rejected,
]);

interface PersistedDailyCampaign {
  enabled: boolean;
  candidateProfileId: string;
  campaignStartDate: string;
  targetDays: number;
  dailyRunHour: number;
  dailyGoal: number;
  lastCompletedLocalDate: string | null;
  daysCompleted: number;
  todayLocalDate: string;
  todayScoutedNewJobs: number;
  todayApplied: number;
  lastScoutedAtUtc: string | null;
}

export interface UpdateDailyCampaignInput {
  enabled?: boolean;
  targetDays?: number;
  dailyRunHour?: number;
  dailyGoal?: number;
  triggerNow?: boolean;
}

const DAILY_CHECK_INTERVAL_MS = 10 * 60 * 1000;
const DEFAULT_PROFILE_ID = 'cpf_sumeet_laxman_suryawanshi';

function toLocalDateStr(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function diffCalendarDays(startYmd: string, endYmd: string): number {
  const [sy, sm, sd] = startYmd.split('-').map(Number);
  const [ey, em, ed] = endYmd.split('-').map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 0;
  const sUtc = Date.UTC(sy, sm - 1, sd);
  const eUtc = Date.UTC(ey, em - 1, ed);
  return Math.max(0, Math.round((eUtc - sUtc) / (24 * 60 * 60 * 1000)));
}

@Injectable()
export class AutopilotService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutopilotService.name);
  private readonly campaignPath = join(process.cwd(), 'data', 'daily-campaign.json');

  private state: AutopilotState = AutopilotState.Idle;
  private runsSinceStart = 0;
  private successCount = 0;
  private failCount = 0;
  private skippedCount = 0;
  private currentJobId: string | null = null;
  private currentItemId: string | null = null;
  private startedAtUtc: Date | null = null;
  private lastActivityAtUtc: Date | null = null;

  private campaign!: PersistedDailyCampaign;
  private campaignPhase: DailyCampaignPhase = 'WAITING';
  private dailyCycleRunning = false;
  private startupTimer: NodeJS.Timeout | null = null;
  private dailyCheckTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly pilotService: PilotService,
    private readonly vigilService: VigilService,
    private readonly compassService: CompassService,
    private readonly ledgerService: LedgerService,
    private readonly deferredJobService: DeferredJobService,
    private readonly emailSyncService: EmailSyncService,
    private readonly scoutService: ScoutService,
  ) {}

  onModuleInit(): void {
    this.campaign = this.loadOrInitCampaign();
    if (process.env.CAREEROS_DISABLE_AUTO_CAMPAIGN === '1') {
      this.campaign.enabled = false;
      this.campaignPhase = 'DISABLED';
      this.saveCampaign();
      this.logger.log('Auto campaign disabled via CAREEROS_DISABLE_AUTO_CAMPAIGN=1');
      return;
    }
    this.rolloverDayIfNeeded();
    this.syncIdlePhase();

    this.dailyCheckTimer = setInterval(() => {
      void this.checkAndRunDailyCycle().catch((err) => {
        this.logger.warn(`Daily campaign check failed: ${(err as Error).message}`);
      });
    }, DAILY_CHECK_INTERVAL_MS);

    this.startupTimer = setTimeout(() => {
      void this.checkAndRunDailyCycle().catch((err) => {
        this.logger.warn(`Startup daily campaign check failed: ${(err as Error).message}`);
      });
    }, 1500);
  }

  onModuleDestroy(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.dailyCheckTimer) {
      clearInterval(this.dailyCheckTimer);
      this.dailyCheckTimer = null;
    }
  }

  private loadOrInitCampaign(): PersistedDailyCampaign {
    const today = toLocalDateStr();
    const defaults: PersistedDailyCampaign = {
      enabled: true,
      candidateProfileId: DEFAULT_PROFILE_ID,
      campaignStartDate: today,
      targetDays: 90,
      dailyRunHour: 8,
      dailyGoal: 0,
      lastCompletedLocalDate: null,
      daysCompleted: 0,
      todayLocalDate: today,
      todayScoutedNewJobs: 0,
      todayApplied: 0,
      lastScoutedAtUtc: null,
    };
    try {
      if (existsSync(this.campaignPath)) {
        const parsed = JSON.parse(readFileSync(this.campaignPath, 'utf8')) as Partial<PersistedDailyCampaign>;
        return { ...defaults, ...parsed };
      }
    } catch (err) {
      this.logger.warn(`Could not read daily-campaign.json, initializing fresh: ${(err as Error).message}`);
    }
    this.saveCampaign(defaults);
    return defaults;
  }

  private saveCampaign(data: PersistedDailyCampaign = this.campaign): void {
    try {
      mkdirSync(dirname(this.campaignPath), { recursive: true });
      writeFileSync(this.campaignPath, JSON.stringify(data, null, 2));
    } catch (err) {
      this.logger.warn(`Failed to persist daily-campaign.json: ${(err as Error).message}`);
    }
  }

  private rolloverDayIfNeeded(): void {
    const today = toLocalDateStr();
    if (this.campaign.todayLocalDate !== today) {
      this.campaign.todayLocalDate = today;
      this.campaign.todayScoutedNewJobs = 0;
      this.campaign.todayApplied = 0;
      this.saveCampaign();
    }
  }

  private hasOfferReceived(candidateProfileId: string): boolean {
    return this.ledgerService
      .listEntries(candidateProfileId)
      .some((e) => e.currentLifecycleStage === ApplicationLifecycleStage.OfferReceived);
  }

  private syncIdlePhase(): void {
    if (this.dailyCycleRunning) return;
    if (!this.campaign.enabled) {
      this.campaignPhase = this.hasOfferReceived(this.campaign.candidateProfileId) ? 'OFFER_RECEIVED' : 'DISABLED';
      return;
    }
    const today = toLocalDateStr();
    if (this.campaign.lastCompletedLocalDate === today) {
      this.campaignPhase = 'DONE_FOR_TODAY';
    } else {
      this.campaignPhase = 'WAITING';
    }
  }

  getDailyCampaign(): DailyCampaignStatus {
    this.rolloverDayIfNeeded();
    if (!this.dailyCycleRunning) this.syncIdlePhase();
    const today = toLocalDateStr();
    const dayNumber = Math.max(1, diffCalendarDays(this.campaign.campaignStartDate, today) + 1);
    const daysRemaining = Math.max(0, this.campaign.targetDays - dayNumber + 1);

    const scoutingNow = this.scoutService.isRefreshingAll;
    const scoutProgress = this.scoutService.getRefreshProgress();
    const applyingNow = this.state === AutopilotState.Running;

    const effectivePhase: DailyCampaignPhase =
      scoutingNow || this.campaignPhase === 'SCOUTING'
        ? 'SCOUTING'
        : this.campaignPhase === 'SYNCING'
          ? 'SYNCING'
          : applyingNow
            ? 'APPLYING'
            : this.campaignPhase;

    const doneForToday =
      effectivePhase === 'DONE_FOR_TODAY' && this.campaign.lastCompletedLocalDate === today;

    const hourStr = `${this.campaign.dailyRunHour}:00 AM`;
    const nextRunLabel =
      effectivePhase === 'SCOUTING'
        ? scoutProgress && scoutProgress.boardsTotal > 0
          ? `Scouting ${scoutProgress.boardsCompleted}/${scoutProgress.boardsTotal} boards (+${scoutProgress.totalDiscovered} new)`
          : 'Scouting all boards…'
        : effectivePhase === 'SYNCING'
          ? 'Syncing Gmail…'
          : effectivePhase === 'APPLYING'
            ? 'Applying now'
            : effectivePhase === 'OFFER_RECEIVED'
              ? 'Goal achieved'
              : !this.campaign.enabled
                ? 'Paused'
                : doneForToday
                  ? `Tomorrow at ${hourStr}`
                  : new Date().getHours() < this.campaign.dailyRunHour
                    ? `Today at ${hourStr}`
                    : 'Starting shortly';

    return {
      enabled: this.campaign.enabled,
      dayNumber,
      targetDays: this.campaign.targetDays,
      daysRemaining,
      daysCompleted: this.campaign.daysCompleted,
      phase: effectivePhase,
      doneForToday,
      todayScoutedNewJobs: this.campaign.todayScoutedNewJobs,
      todayApplied: this.campaign.todayApplied,
      dailyGoal: this.campaign.dailyGoal,
      dailyRunHour: this.campaign.dailyRunHour,
      nextRunLabel,
      campaignStartDate: this.campaign.campaignStartDate,
      lastCompletedLocalDate: this.campaign.lastCompletedLocalDate,
      lastScoutedAtUtc: this.campaign.lastScoutedAtUtc,
    };
  }

  updateDailyCampaign(input: UpdateDailyCampaignInput): DailyCampaignStatus {
    if (input.enabled !== undefined) this.campaign.enabled = input.enabled;
    if (input.targetDays !== undefined) this.campaign.targetDays = Math.max(1, Math.min(365, input.targetDays));
    if (input.dailyRunHour !== undefined) this.campaign.dailyRunHour = Math.max(0, Math.min(23, input.dailyRunHour));
    if (input.dailyGoal !== undefined) this.campaign.dailyGoal = Math.max(0, Math.min(5000, input.dailyGoal));
    if (input.triggerNow) {
      this.campaign.lastCompletedLocalDate = null;
      this.campaign.enabled = true;
    }
    this.saveCampaign();
    if (input.triggerNow || (input.enabled && !this.dailyCycleRunning)) {
      void this.checkAndRunDailyCycle(Boolean(input.triggerNow));
    }
    return this.getDailyCampaign();
  }

  async checkAndRunDailyCycle(forceIgnoreHour = false): Promise<void> {
    if (!this.campaign.enabled) {
      this.syncIdlePhase();
      return;
    }
    if (this.dailyCycleRunning || this.state === AutopilotState.Running || this.state === AutopilotState.Paused) {
      return;
    }
    if (this.hasOfferReceived(this.campaign.candidateProfileId)) {
      this.campaign.enabled = false;
      this.campaignPhase = 'OFFER_RECEIVED';
      this.saveCampaign();
      this.logger.log('Offer received in ledger — stopping infinite daily campaign loop!');
      return;
    }

    this.rolloverDayIfNeeded();
    const today = toLocalDateStr();
    if (this.campaign.lastCompletedLocalDate === today) {
      this.campaignPhase = 'DONE_FOR_TODAY';
      return;
    }

    const nowHour = new Date().getHours();
    if (!forceIgnoreHour && this.campaign.lastCompletedLocalDate !== null && nowHour < this.campaign.dailyRunHour) {
      this.campaignPhase = 'WAITING';
      return;
    }

    await this.runDailyCycle();
  }

  private checkStopOrPauseRequested(): boolean {
    const s = this.state as AutopilotState;
    if (s === AutopilotState.Stopping) {
      this.state = AutopilotState.Stopped;
      return true;
    }
    return s === AutopilotState.Paused;
  }

  private async runDailyCycle(): Promise<void> {
    const profileId = this.campaign.candidateProfileId;
    const today = toLocalDateStr();
    this.dailyCycleRunning = true;
    this.state = AutopilotState.Running;
    this.campaignPhase = 'SCOUTING';
    this.runsSinceStart = 0;
    this.successCount = 0;
    this.failCount = 0;
    this.skippedCount = 0;
    this.startedAtUtc = new Date();
    this.lastActivityAtUtc = new Date();

    const dayNum = Math.max(1, diffCalendarDays(this.campaign.campaignStartDate, today) + 1);
    this.logger.log(`=== Daily Campaign Day ${dayNum}/${this.campaign.targetDays} starting ===`);

    try {
      const settings = this.vigilService.getSettings();
      if (!settings.enabled) {
        this.vigilService.updateSettings({ enabled: true });
      }

      // Phase 1: Scout all boards for new job listings (skip if already scouted today within last 60 minutes)
      const recentlyScouted =
        this.campaign.lastScoutedAtUtc &&
        toLocalDateStr(new Date(this.campaign.lastScoutedAtUtc)) === today &&
        Date.now() - new Date(this.campaign.lastScoutedAtUtc).getTime() < 60 * 60 * 1000;
      if (recentlyScouted) {
        this.logger.log(
          `Day ${dayNum} Phase 1: Skipping full board refresh (last scouted at ${this.campaign.lastScoutedAtUtc} < 60m ago)`,
        );
      } else {
        try {
          this.logger.log(`Day ${dayNum} Phase 1: Scouting all job boards...`);
          const scoutRes = await this.scoutService.refreshAllBoards();
          this.campaign.todayScoutedNewJobs += scoutRes.totalDiscovered;
          this.campaign.lastScoutedAtUtc = new Date().toISOString();
          this.saveCampaign();
          this.logger.log(
            `Day ${dayNum} Scout complete: +${scoutRes.totalDiscovered} new listings across ${scoutRes.boardsProcessed} boards (${scoutRes.boardsFailed} failed)`,
          );
        } catch (scoutErr) {
          this.logger.warn(`Day ${dayNum} Scout error (continuing to apply): ${(scoutErr as Error).message}`);
        }
      }

      if (this.checkStopOrPauseRequested()) return;

      // Phase 2: Divide eligible discovered companies into equal-sized batches and apply until empty
      // (or up to dailyGoal when a positive cap > 0 is explicitly set)
      this.campaignPhase = 'APPLYING';
      const batchPlan = this.computeDynamicBatchPlan(profileId);
      const batchTargetSize = batchPlan.batchSize > 0 ? batchPlan.batchSize : 25;
      this.logger.log(
        `Day ${dayNum} Phase 2: ${batchPlan.totalEligible} eligible companies today → running ${batchPlan.numBatches} equal batches of ${batchTargetSize} until empty`,
      );
      while (this.campaign.dailyGoal <= 0 || this.campaign.todayApplied < this.campaign.dailyGoal) {
        if (this.checkStopOrPauseRequested()) return;
        const batchCap =
          this.campaign.dailyGoal > 0
            ? Math.min(batchTargetSize, this.campaign.dailyGoal - this.campaign.todayApplied)
            : batchTargetSize;
        const enqueued = this.enqueueEligibleBatch(profileId, batchCap);
        if (enqueued === 0) {
          this.logger.log(`Day ${dayNum}: all eligible discovered jobs exhausted for today.`);
          break;
        }
        const res = await this.runBatchLoop(profileId, enqueued, true);
        this.campaign.todayApplied += res.processed;
        this.saveCampaign();
        if (res.stoppedByUser) {
          return;
        }
      }

      // Phase 3: Reconcile thank-you confirmation emails in Gmail
      this.campaignPhase = 'SYNCING';
      await new Promise((r) => setTimeout(r, 20_000));
      await this.emailSyncService
        .syncInbox({ candidateProfileId: profileId, lookbackDays: 2, reconcileUnconfirmed: true })
        .catch((err) => this.logger.warn(`Day ${dayNum} EmailSync warning: ${(err as Error).message}`));

      this.campaign.lastCompletedLocalDate = today;
      this.campaign.daysCompleted += 1;
      this.saveCampaign();
      this.campaignPhase = 'DONE_FOR_TODAY';
      this.state = AutopilotState.Idle;
      this.logger.log(
        `=== Daily Campaign Day ${dayNum} complete — +${this.campaign.todayScoutedNewJobs} scouted, ${this.campaign.todayApplied} applied today ===`,
      );
    } catch (err) {
      this.logger.error(`Daily campaign error: ${(err as Error).message}`);
      this.state = AutopilotState.Idle;
    } finally {
      this.dailyCycleRunning = false;
      this.syncIdlePhase();
    }
  }

  getStatus(): AutopilotStatus {
    return {
      state: this.state,
      runsSinceStart: this.runsSinceStart,
      successCount: this.successCount,
      failCount: this.failCount,
      skippedCount: this.skippedCount,
      currentJobId: this.currentJobId,
      currentItemId: this.currentItemId,
      startedAtUtc: this.startedAtUtc,
      lastActivityAtUtc: this.lastActivityAtUtc,
      dailyCampaign: this.getDailyCampaign(),
    };
  }

  private computeDynamicBatchPlan(
    candidateProfileId: string,
  ): { totalEligible: number; numBatches: number; batchSize: number } {
    const settings = this.vigilService.getSettings();
    const { matches } = this.compassService.scoreAllJobs(candidateProfileId);
    const eligibleCompanies = new Set<string>();
    const DAY_CAP = CAP_TIERS[0]?.limit ?? 1;

    for (const m of matches) {
      if (this.ledgerService.hasApplied(candidateProfileId, m.jobListingId, m.applyUrl)) continue;
      if (m.matchScore < settings.minFitScore) continue;
      if (isBlocklistedCompany(m.companyName)) continue;
      if (isSeniorRole(m.jobTitle)) continue;
      if (this.checkCompanyCap(candidateProfileId, m.companyName)) continue;
      const ck = m.companyName.toLowerCase();
      if (DAY_CAP >= 1 && !eligibleCompanies.has(ck)) {
        eligibleCompanies.add(ck);
      }
    }

    const totalEligible = eligibleCompanies.size;
    if (totalEligible <= 0) return { totalEligible: 0, numBatches: 0, batchSize: 0 };
    if (totalEligible <= 25) return { totalEligible, numBatches: 1, batchSize: totalEligible };
    const numBatches = Math.max(2, Math.min(10, Math.round(totalEligible / 30)));
    const batchSize = Math.ceil(totalEligible / numBatches);
    return { totalEligible, numBatches, batchSize };
  }

  private enqueueEligibleBatch(candidateProfileId: string, cap: number): number {
    this.vigilService.clearPendingQueue();
    const settings = this.vigilService.getSettings();
    const { matches } = this.compassService.scoreAllJobs(candidateProfileId);

    const historyCounts = new Map<string, number>();
    for (const e of this.ledgerService.listEntries(candidateProfileId)) {
      if (!CONFIRMED_APPLIED_STAGES.has(e.currentLifecycleStage)) continue;
      const k = e.companyName.toLowerCase();
      historyCounts.set(k, (historyCounts.get(k) ?? 0) + 1);
    }

    const isLoginWalledAts = (url: string): boolean =>
      /myworkdayjobs\.com|myworkday\.com|icims\.com/i.test(url ?? '');

    const byCompany = new Map<string, typeof matches>();
    for (const m of matches) {
      const key = m.companyName.toLowerCase();
      if (!byCompany.has(key)) byCompany.set(key, []);
      byCompany.get(key)!.push(m);
    }
    for (const list of byCompany.values()) {
      list.sort((a, b) => {
        const walledDiff = Number(isLoginWalledAts(a.applyUrl)) - Number(isLoginWalledAts(b.applyUrl));
        if (walledDiff !== 0) return walledDiff;
        return b.matchScore - a.matchScore;
      });
    }
    const interleaved: typeof matches = [];
    const groups = Array.from(byCompany.entries())
      .sort(([aKey, aList], [bKey, bList]) => {
        const aWalled = Number(isLoginWalledAts(aList[0]?.applyUrl ?? ''));
        const bWalled = Number(isLoginWalledAts(bList[0]?.applyUrl ?? ''));
        if (aWalled !== bWalled) return aWalled - bWalled;
        const countDiff = (historyCounts.get(aKey) ?? 0) - (historyCounts.get(bKey) ?? 0);
        if (countDiff !== 0) return countDiff;
        return (bList[0]?.matchScore ?? 0) - (aList[0]?.matchScore ?? 0);
      })
      .map(([, list]) => list);
    const maxLen = groups.length ? Math.max(...groups.map((g) => g.length)) : 0;
    for (let i = 0; i < maxLen; i++) {
      for (const group of groups) {
        if (group[i]) interleaved.push(group[i]);
      }
    }

    this.deferredJobService.clearAll();

    let enqueued = 0;
    let skippedByFilter = 0;
    const enqueuedPerCompany = new Map<string, number>();
    const enqueuedUrls = new Set<string>();
    const normalizeUrl = (u: string): string => (u ?? '').split('?')[0].toLowerCase().replace(/\/$/, '');

    for (const match of interleaved) {
      if (this.ledgerService.hasApplied(candidateProfileId, match.jobListingId, match.applyUrl)) continue;

      const urlKey = normalizeUrl(match.applyUrl);
      if (urlKey && enqueuedUrls.has(urlKey)) {
        continue;
      }

      if (match.matchScore < settings.minFitScore) continue;

      if (isBlocklistedCompany(match.companyName)) {
        this.deferredJobService.record({
          candidateProfileId,
          jobListingId: match.jobListingId,
          companyName: match.companyName,
          jobTitle: match.jobTitle,
          applyUrl: match.applyUrl,
          fitScore: match.matchScore,
          reason: DeferredReason.Blocklisted,
          capDetail: null,
          nextEligibleAtUtc: null,
        });
        skippedByFilter++;
        continue;
      }
      if (isSeniorRole(match.jobTitle)) {
        this.deferredJobService.record({
          candidateProfileId,
          jobListingId: match.jobListingId,
          companyName: match.companyName,
          jobTitle: match.jobTitle,
          applyUrl: match.applyUrl,
          fitScore: match.matchScore,
          reason: DeferredReason.SeniorRole,
          capDetail: null,
          nextEligibleAtUtc: null,
        });
        skippedByFilter++;
        continue;
      }
      const capHit = this.checkCompanyCap(candidateProfileId, match.companyName);
      if (capHit) {
        this.deferredJobService.record({
          candidateProfileId,
          jobListingId: match.jobListingId,
          companyName: match.companyName,
          jobTitle: match.jobTitle,
          applyUrl: match.applyUrl,
          fitScore: match.matchScore,
          reason: DeferredReason.CompanyCap,
          capDetail: capHit.label,
          nextEligibleAtUtc: capHit.nextEligibleAtUtc,
        });
        skippedByFilter++;
        continue;
      }
      const companyKey = match.companyName.toLowerCase();
      const queuedSoFar = enqueuedPerCompany.get(companyKey) ?? 0;
      const DAY_CAP = CAP_TIERS[0]?.limit ?? 1;
      if (queuedSoFar >= DAY_CAP) {
        this.deferredJobService.record({
          candidateProfileId,
          jobListingId: match.jobListingId,
          companyName: match.companyName,
          jobTitle: match.jobTitle,
          applyUrl: match.applyUrl,
          fitScore: match.matchScore,
          reason: DeferredReason.InFlightCap,
          capDetail: `${queuedSoFar}/${DAY_CAP} per day (this batch)`,
          nextEligibleAtUtc: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });
        skippedByFilter++;
        continue;
      }

      if (cap > 0 && enqueued >= cap) continue;

      try {
        this.vigilService.enqueueJob({
          candidateProfileId,
          jobListingId: match.jobListingId,
          companyName: match.companyName,
          jobTitle: match.jobTitle,
          applyUrl: match.applyUrl,
          fitScore: match.matchScore,
          profileLabel: match.recommendedProfileLabel ?? null,
          applyProfileId: match.recommendedProfileId ?? null,
        });
        enqueuedPerCompany.set(companyKey, queuedSoFar + 1);
        if (urlKey) enqueuedUrls.add(urlKey);
        enqueued++;
      } catch {
        // ConflictException: already in queue — skip
      }
    }
    this.logger.log(
      `Launch: enqueued ${enqueued}/${cap > 0 ? cap : 'unlimited'} (skipped ${skippedByFilter} by company/seniority filter)`,
    );
    return enqueued;
  }

  launch(input: StartAutopilotInput): AutopilotStatus {
    if (this.state === AutopilotState.Running) {
      throw new BadRequestException('Autopilot is already running');
    }

    const settings = this.vigilService.getSettings();
    if (!settings.enabled) {
      this.vigilService.updateSettings({ enabled: true });
    }

    const cap = input.batchSize ?? settings.maxPerNight;
    this.enqueueEligibleBatch(input.candidateProfileId, cap);

    return this.start(input);
  }

  start(input: StartAutopilotInput): AutopilotStatus {
    if (this.state === AutopilotState.Running) {
      throw new BadRequestException('Autopilot is already running');
    }

    const settings = this.vigilService.getSettings();
    if (!settings.enabled) {
      throw new BadRequestException(
        'Vigil is disabled — enable it via PATCH /vigil/settings before starting autopilot',
      );
    }

    this.state = AutopilotState.Running;
    this.runsSinceStart = 0;
    this.successCount = 0;
    this.failCount = 0;
    this.skippedCount = 0;
    this.startedAtUtc = new Date();
    this.lastActivityAtUtc = new Date();

    const cap = input.batchSize ?? settings.maxPerNight;
    this.logger.log(`Autopilot starting — candidateProfileId: ${input.candidateProfileId}, cap: ${cap}`);

    // Fire-and-forget: runs the batch loop in the background
    this.runBatchLoop(input.candidateProfileId, cap).catch((err) => {
      this.logger.error(`Autopilot batch loop crashed: ${(err as Error).message}`);
      this.state = AutopilotState.Stopped;
    });

    return this.getStatus();
  }

  pause(): AutopilotStatus {
    if (this.state !== AutopilotState.Running) {
      throw new BadRequestException(`Cannot pause — autopilot is ${this.state}`);
    }
    this.state = AutopilotState.Paused;
    this.logger.log('Autopilot paused');
    return this.getStatus();
  }

  resume(input: StartAutopilotInput): AutopilotStatus {
    if (this.state !== AutopilotState.Paused) {
      throw new BadRequestException(`Cannot resume — autopilot is ${this.state}`);
    }
    const settings = this.vigilService.getSettings();
    const cap = input.batchSize ?? settings.maxPerNight;
    this.state = AutopilotState.Running;
    this.logger.log('Autopilot resumed');

    this.runBatchLoop(input.candidateProfileId, cap).catch((err) => {
      this.logger.error(`Autopilot batch loop crashed on resume: ${(err as Error).message}`);
      this.state = AutopilotState.Stopped;
    });

    return this.getStatus();
  }

  stop(): AutopilotStatus {
    if (this.state === AutopilotState.Idle || this.state === AutopilotState.Stopped) {
      throw new BadRequestException(`Cannot stop — autopilot is already ${this.state}`);
    }
    this.state = AutopilotState.Stopping;
    this.logger.log('Autopilot stop requested — will halt after current item');
    return this.getStatus();
  }

  // ── Company cap ───────────────────────────────────────────────────────────
  // Returns the violated tier info (label + when the cap resets) or null if under cap.

  private checkCompanyCap(
    candidateProfileId: string,
    companyName: string,
  ): { label: string; nextEligibleAtUtc: Date } | null {
    const allEntries = this.ledgerService.listEntries(candidateProfileId);
    const companyLower = companyName.toLowerCase();
    const now = Date.now();

    for (const tier of CAP_TIERS) {
      const windowMs = tier.windowDays * 24 * 60 * 60 * 1000;
      const windowStart = now - windowMs;
      const thirtyMinsAgo = now - 30 * 60 * 1000;
      const windowEntries = allEntries.filter((e) => {
        if (e.companyName.toLowerCase() !== companyLower) return false;
        const isCountedStage =
          CONFIRMED_APPLIED_STAGES.has(e.currentLifecycleStage) ||
          e.currentLifecycleStage === ApplicationLifecycleStage.Queued ||
          e.currentLifecycleStage === ApplicationLifecycleStage.Applying ||
          (e.currentLifecycleStage === ApplicationLifecycleStage.SubmissionUnknown &&
            new Date(e.createdAtUtc).getTime() >= thirtyMinsAgo);
        if (!isCountedStage) return false;
        return new Date(e.createdAtUtc).getTime() >= windowStart;
      });
      if (windowEntries.length >= tier.limit) {
        // The cap resets when the oldest entry in this window falls out of the window.
        const oldestMs = Math.min(...windowEntries.map((e) => new Date(e.createdAtUtc).getTime()));
        const nextEligibleAtUtc = new Date(oldestMs + windowMs + 60_000); // +1 min buffer
        return {
          label: `${windowEntries.length}/${tier.limit} per ${tier.label}`,
          nextEligibleAtUtc,
        };
      }
    }
    return null;
  }

  // ── Batch loop ────────────────────────────────────────────────────────────

  private async runBatchLoop(
    candidateProfileId: string,
    cap: number,
    keepRunning = false,
  ): Promise<{ processed: number; stoppedByUser: boolean }> {
    let processed = 0;

    while (cap <= 0 || processed < cap) {
      // Respect pause/stop signals between items
      if (this.state === AutopilotState.Paused) {
        this.logger.log('Autopilot paused — batch loop suspended');
        return { processed, stoppedByUser: true };
      }
      if (this.state === AutopilotState.Stopping) {
        this.state = AutopilotState.Stopped;
        this.logger.log('Autopilot stopped');
        return { processed, stoppedByUser: true };
      }

      const item = this.vigilService.dequeueNext();
      if (!item) {
        this.logger.log('Autopilot: queue exhausted, batch complete');
        break;
      }

      this.currentItemId = item.vigilQueueItemId;
      this.currentJobId = item.jobListingId;
      this.lastActivityAtUtc = new Date();
      this.vigilService.markApplying(item.vigilQueueItemId);

      this.logger.log(
        `Autopilot processing [${processed + 1}/${cap > 0 ? cap : '∞'}]: ${item.companyName} / ${item.jobTitle}`,
      );

      try {
        const RUN_TIMEOUT_MS = 5 * 60 * 1000;
        const run = await Promise.race([
          this.pilotService.startLiveRun({
            candidateProfileId,
            jobListingId: item.jobListingId,
            applyProfileId: item.applyProfileId ?? null,
            profileLabel: item.profileLabel ?? null,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Run timed out after 5 minutes')), RUN_TIMEOUT_MS),
          ),
        ]);

        this.vigilService.markApplied(item.vigilQueueItemId, {
          ledgerEntryId: run.ledgerEntryId ?? '',
          pilotRunId: run.pilotRunId,
        });

        this.successCount++;
        this.logger.log(`Autopilot ✓ ${item.companyName} / ${item.jobTitle} — run: ${run.pilotRunId}`);
      } catch (err) {
        const message = (err as Error).message ?? 'unknown error';
        if (message.includes('timed out')) {
          await this.pilotService.forceCloseBrowser().catch(() => {});
        }
        if (err instanceof ConflictException) {
          // Already applied — silently skip, don't surface in Needs Review
          this.vigilService.markSkipped(item.vigilQueueItemId, 'duplicate');
          this.skippedCount++;
          this.logger.log(`Autopilot skip (duplicate): ${item.companyName} / ${item.jobTitle}`);
        } else {
          this.vigilService.markFailed(item.vigilQueueItemId, message);
          this.failCount++;
          this.logger.warn(`Autopilot ✗ ${item.companyName} / ${item.jobTitle} — ${message}`);
        }
      }

      // Release browser renderer memory between jobs — prevents Chromium from
      // accumulating cached resources across all pages in a batch.
      await this.pilotService.resetBrowserContext().catch(() => {});

      this.runsSinceStart++;
      this.currentItemId = null;
      this.currentJobId = null;
      this.lastActivityAtUtc = new Date();
      processed++;

      if (this.state === AutopilotState.Running && (cap <= 0 || processed < cap)) {
        await new Promise<void>((resolve) => setTimeout(resolve, 2500));
      }
    }

    if (!keepRunning) {
      this.state = AutopilotState.Idle;
      this.logger.log(
        `Autopilot batch complete — success: ${this.successCount}, failed: ${this.failCount}, skipped: ${this.skippedCount}`,
      );

      // Schedule email confirmation check 90s after batch finishes to confirm thank-you emails
      if (this.successCount > 0) {
        setTimeout(() => {
          void this.emailSyncService
            .syncInbox({ candidateProfileId, lookbackDays: 2, reconcileUnconfirmed: true })
            .catch(() => {});
        }, 90_000);
      }
    }

    return { processed, stoppedByUser: false };
  }
}
