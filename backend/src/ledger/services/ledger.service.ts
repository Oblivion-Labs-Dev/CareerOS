import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { canonicalizeUrl } from '../../scout/utils/dedup.util';
import { ApplicationLifecycleStage } from '../enums/ledger.enums';
import { CreateEntryInput } from '../interfaces/create-entry.interface';
import { UpdateStageInput } from '../interfaces/update-stage.interface';
import {
  ApplicationTrackerEntry,
  BlockingContradictionRecord,
} from '../models/application-tracker-entry.model';
import { StageTransition } from '../models/stage-transition.model';
import { FilledQuestionAnswerRecord, SubmissionReceipt } from '../models/submission-receipt.model';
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
        existing.currentLifecycleStage === ApplicationLifecycleStage.SubmissionUnknown
      ) {
        // Retry: reset to Queued with new pilot run ID, preserve original createdAtUtc
        const retried: ApplicationTrackerEntry = {
          ...existing,
          pilotRunId: input.pilotRunId ?? null,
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

  clearAll(): void {
    this.ledgerRepository.clearAll();
  }

  stampSubmitAttempted(applicationTrackerEntryId: string): ApplicationTrackerEntry {
    const entry = this.getEntryById(applicationTrackerEntryId);
    const updated: ApplicationTrackerEntry = {
      ...entry,
      submitAttemptedAtUtc: new Date(),
      stageLastUpdatedAtUtc: new Date(),
    };
    return this.ledgerRepository.saveEntry(updated);
  }

  recordBlockingContradictions(
    applicationTrackerEntryId: string,
    contradictions: BlockingContradictionRecord[],
  ): ApplicationTrackerEntry {
    const entry = this.getEntryById(applicationTrackerEntryId);
    const existing = entry.blockingContradictions ?? [];
    const updated: ApplicationTrackerEntry = {
      ...entry,
      blockingContradictions: [...existing, ...contradictions],
      stageLastUpdatedAtUtc: new Date(),
    };
    return this.ledgerRepository.saveEntry(updated);
  }

  clearBlockingContradictions(applicationTrackerEntryId: string): ApplicationTrackerEntry {
    const entry = this.getEntryById(applicationTrackerEntryId);
    const updated: ApplicationTrackerEntry = {
      ...entry,
      blockingContradictions: [],
      stageLastUpdatedAtUtc: new Date(),
    };
    return this.ledgerRepository.saveEntry(updated);
  }

  saveReceipt(input: {
    candidateProfileId: string;
    ledgerEntryId: string;
    pilotRunId: string | null;
    jobListingId: string;
    companyName: string;
    jobTitle: string;
    applyUrl: string;
    resumeFileId: string | null;
    resumeFilename: string | null;
    filledQa: FilledQuestionAnswerRecord[];
    preSubmitScreenshot: string | null;
    confirmationScreenshot: string | null;
    policyDecision: string;
  }): SubmissionReceipt {
    const submissionHash = createHash('sha256')
      .update(
        JSON.stringify({
          ledgerEntryId: input.ledgerEntryId,
          applyUrl: canonicalizeUrl(input.applyUrl),
          filledQa: input.filledQa,
          policyDecision: input.policyDecision,
        }),
      )
      .digest('hex')
      .slice(0, 24);

    const receipt: SubmissionReceipt = {
      receiptId: `rcp_${randomUUID().slice(0, 12)}`,
      ...input,
      submissionHash,
      createdAtUtc: new Date(),
    };
    return this.ledgerRepository.saveReceipt(receipt);
  }

  getReceipt(applicationTrackerEntryId: string): SubmissionReceipt {
    this.getEntryById(applicationTrackerEntryId);
    const receipt = this.ledgerRepository.findReceiptByLedgerEntryId(applicationTrackerEntryId);
    if (!receipt) {
      throw new NotFoundException(`SubmissionReceipt for ${applicationTrackerEntryId} not found`);
    }
    return receipt;
  }

  closeDuplicateApplications(
    candidateProfileId: string,
    applyUrl: string,
    excludeEntryId: string,
  ): number {
    const targetCanonical = canonicalizeUrl(applyUrl);
    if (!targetCanonical) return 0;
    let closed = 0;
    for (const entry of this.ledgerRepository.findAllEntries(candidateProfileId)) {
      if (entry.applicationTrackerEntryId === excludeEntryId) continue;
      if (canonicalizeUrl(entry.applyUrl) !== targetCanonical) continue;
      if (
        entry.currentLifecycleStage === ApplicationLifecycleStage.Queued ||
        entry.currentLifecycleStage === ApplicationLifecycleStage.NeedsReview ||
        entry.currentLifecycleStage === ApplicationLifecycleStage.DraftReady
      ) {
        this.updateStage(entry.applicationTrackerEntryId, {
          newLifecycleStage: ApplicationLifecycleStage.Withdrawn,
          note: `Auto-closed duplicate posting after submission of ${excludeEntryId}`,
        });
        closed++;
      }
    }
    return closed;
  }
}
