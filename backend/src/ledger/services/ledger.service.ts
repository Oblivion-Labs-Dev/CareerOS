import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ApplicationLifecycleStage } from '../enums/ledger.enums';
import { CreateEntryInput } from '../interfaces/create-entry.interface';
import { UpdateStageInput } from '../interfaces/update-stage.interface';
import { ApplicationTrackerEntry } from '../models/application-tracker-entry.model';
import { StageTransition } from '../models/stage-transition.model';
import { LedgerRepository } from '../repositories/ledger.repository';
import { generateEntryId, generateTransitionId } from '../utils/ledger-id.util';

@Injectable()
export class LedgerService {
  private readonly logger = new Logger(LedgerService.name);

  constructor(private readonly ledgerRepository: LedgerRepository) {}

  // CareerOS rule (is_duplicate_application): a job that already has a ledger entry in
  // ANY stage must not be re-created/re-applied as "new". Retries happen by requeuing the
  // existing row, not a fresh application. `excludeStages` lets the live-run path allow
  // genuinely in-progress/retryable rows (Queued/Applying/NeedsReview) through.
  // Matches on jobListingId OR canonical applyUrl (board refresh mints new IDs for the
  // same posting), so the stable job-id-in-URL is the real key.
  hasApplied(
    candidateProfileId: string,
    jobListingId: string,
    applyUrl?: string,
    excludeStages: ApplicationLifecycleStage[] = [],
  ): boolean {
    const counts = (entry: ApplicationTrackerEntry | undefined): boolean =>
      !!entry && !excludeStages.includes(entry.currentLifecycleStage);
    if (counts(this.ledgerRepository.findEntryByJob(candidateProfileId, jobListingId))) return true;
    if (applyUrl && counts(this.ledgerRepository.findEntryByApplyUrl(candidateProfileId, applyUrl))) return true;
    return false;
  }

  createEntry(input: CreateEntryInput): ApplicationTrackerEntry {
    const isManual = input.applicationOrigin === 'MANUAL';
    const jobListingId =
      input.jobListingId?.trim() ||
      `manual_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const applyUrl = (input.applyUrl ?? '').trim();

    // Check by jobListingId (primary) and non-empty applyUrl (secondary — board refresh changes IDs)
    const existing =
      (input.jobListingId ? this.ledgerRepository.findEntryByJob(input.candidateProfileId, jobListingId) : undefined) ??
      (applyUrl ? this.ledgerRepository.findEntryByApplyUrl(input.candidateProfileId, applyUrl) : undefined);
    if (existing) {
      if (
        existing.currentLifecycleStage === ApplicationLifecycleStage.NeedsReview ||
        existing.currentLifecycleStage === ApplicationLifecycleStage.SubmissionUnknown ||
        existing.currentLifecycleStage === ApplicationLifecycleStage.ActionRequired
      ) {
        // Retry: reset to Queued with new pilot run ID, preserve original createdAtUtc
        const retried: ApplicationTrackerEntry = {
          ...existing,
          pilotRunId: input.pilotRunId ?? null,
          profileLabel: input.profileLabel ?? existing.profileLabel ?? null,
          applyProfileId: input.applyProfileId ?? existing.applyProfileId ?? null,
          currentLifecycleStage: ApplicationLifecycleStage.Queued,
          stageLastUpdatedAtUtc: new Date(),
        };
        this.ledgerRepository.saveEntry(retried);
        this.logger.log(`Ledger retry: ${existing.applicationTrackerEntryId} → Queued (was ${existing.currentLifecycleStage}) — ${input.companyName}`);
        return retried;
      }
      throw new ConflictException(
        `Already have a Ledger entry for profile ${input.candidateProfileId} + job ${jobListingId}`,
      );
    }

    const now = new Date();
    const appliedDate = input.appliedAtUtc ? new Date(input.appliedAtUtc) : now;
    const stage =
      input.initialStage ??
      (isManual ? ApplicationLifecycleStage.Submitted : ApplicationLifecycleStage.Queued);
    const isSubmittedLike =
      stage === ApplicationLifecycleStage.Submitted ||
      stage === ApplicationLifecycleStage.AcknowledgedByEmployer ||
      stage === ApplicationLifecycleStage.InterviewScheduled ||
      stage === ApplicationLifecycleStage.OfferReceived;

    const entry: ApplicationTrackerEntry = {
      applicationTrackerEntryId: generateEntryId(),
      candidateProfileId: input.candidateProfileId,
      jobListingId,
      companyName: input.companyName.trim(),
      jobTitle: input.jobTitle.trim(),
      applyUrl,
      pilotRunId: input.pilotRunId ?? null,
      profileLabel: input.profileLabel ?? null,
      applyProfileId: input.applyProfileId ?? null,
      applicationOrigin: isManual ? 'MANUAL' : 'AUTOPILOT',
      sourcePlatform: input.sourcePlatform?.trim() || (isManual ? 'LinkedIn' : null),
      locationText: input.locationText?.trim() || null,
      notes: input.notes?.trim() || null,
      currentLifecycleStage: stage,
      stageLastUpdatedAtUtc: now,
      submitAttemptedAtUtc: isManual ? appliedDate : null,
      applicationSubmittedAtUtc: isManual && isSubmittedLike ? appliedDate : null,
      createdAtUtc: appliedDate,
    };

    this.ledgerRepository.saveEntry(entry);
    this.logger.log(
      `Entry created [${entry.applicationOrigin}]: ${entry.applicationTrackerEntryId} — ${entry.companyName} / ${entry.jobTitle}`,
    );
    this.emitCloudMetric(entry.companyName, entry.currentLifecycleStage, entry.sourcePlatform);
    return entry;
  }

  updateStage(applicationTrackerEntryId: string, input: UpdateStageInput): ApplicationTrackerEntry {
    const entry = this.ledgerRepository.findEntryById(applicationTrackerEntryId);
    if (!entry) throw new NotFoundException(`LedgerEntry ${applicationTrackerEntryId} not found`);

    const previousStage = entry.currentLifecycleStage;
    const now = new Date();

    const transition: StageTransition = {
      transitionId: generateTransitionId(),
      applicationTrackerEntryId,
      previousLifecycleStage: previousStage,
      newLifecycleStage: input.newLifecycleStage,
      transitionedAtUtc: now,
      note: input.note ?? null,
    };
    this.ledgerRepository.saveTransition(transition);

    const updated: ApplicationTrackerEntry = {
      ...entry,
      currentLifecycleStage: input.newLifecycleStage,
      stageLastUpdatedAtUtc: now,
      notes: input.note !== undefined && input.note !== null ? input.note : entry.notes ?? null,
      // Stamp the moment the submit click was issued — written once, never overwritten
      submitAttemptedAtUtc:
        input.newLifecycleStage === ApplicationLifecycleStage.Applying && entry.submitAttemptedAtUtc === null
          ? now
          : entry.submitAttemptedAtUtc,
      applicationSubmittedAtUtc:
        input.newLifecycleStage === ApplicationLifecycleStage.Submitted && entry.applicationSubmittedAtUtc === null
          ? now
          : entry.applicationSubmittedAtUtc,
    };

    this.ledgerRepository.saveEntry(updated);
    this.logger.log(
      `Entry ${applicationTrackerEntryId} stage: ${previousStage} → ${input.newLifecycleStage}`,
    );
    this.emitCloudMetric(updated.companyName, updated.currentLifecycleStage, updated.sourcePlatform);
    return updated;
  }

  listEntries(candidateProfileId?: string): ApplicationTrackerEntry[] {
    return this.ledgerRepository.findAllEntries(candidateProfileId);
  }

  getEntryById(applicationTrackerEntryId: string): ApplicationTrackerEntry {
    const entry = this.ledgerRepository.findEntryById(applicationTrackerEntryId);
    if (!entry) throw new NotFoundException(`LedgerEntry ${applicationTrackerEntryId} not found`);
    return entry;
  }

  getTransitions(applicationTrackerEntryId: string): StageTransition[] {
    if (!this.ledgerRepository.findEntryById(applicationTrackerEntryId)) {
      throw new NotFoundException(`LedgerEntry ${applicationTrackerEntryId} not found`);
    }
    return this.ledgerRepository.findTransitionsByEntry(applicationTrackerEntryId);
  }

  deleteEntry(applicationTrackerEntryId: string): void {
    const existed = this.ledgerRepository.deleteEntry(applicationTrackerEntryId);
    if (!existed) throw new NotFoundException(`LedgerEntry ${applicationTrackerEntryId} not found`);
    this.logger.log(`Entry deleted: ${applicationTrackerEntryId}`);
  }


  private emitCloudMetric(companyName: string, stage: string, sourcePlatform?: string | null): void {
    const relayUrl = (process.env.CAREEROS_RELAY_URL ?? '').replace(/\/+$/, '');
    const token = process.env.CAREEROS_ACCOUNT_TOKEN ?? '';
    if (!relayUrl || !token) return;
    void fetch(`${relayUrl}/api/cloud/metrics/application`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        company: companyName,
        stage,
        source: sourcePlatform ?? null,
        timestamp: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(5000),
    }).catch(() => {});
  }

  clearAll(): void {
    this.ledgerRepository.clearAll();
  }
}
