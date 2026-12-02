import { Injectable, Logger } from '@nestjs/common';
import { ApplicationLifecycleStage } from '../../ledger/enums/ledger.enums';
import { LedgerService } from '../../ledger/services/ledger.service';
import { RecallService } from '../../recall/services/recall.service';
import { labelsMatch } from '../../recall/utils/label-normalize.util';
import { VigilService } from '../../vigil/services/vigil.service';
import { PilotRepository } from '../repositories/pilot.repository';
import { requeueRefusalReason } from '../safety';
import {
  groupPendingQuestions,
  JobPendingQuestions,
  QuestionGroup,
} from '../utils/question-groups.util';

export interface AnswerGroupInput {
  candidateProfileId: string;
  questionLabel: string;
  answerText: string;
  jobListingIds: string[];
}

// Surfaces the "answer once, unblock many" view over the review pile, and acts on an
// answer by saving it to the recall library (consulted at fill time) and requeuing the
// jobs it clears.
@Injectable()
export class QuestionsService {
  private readonly logger = new Logger(QuestionsService.name);

  constructor(
    private readonly ledgerService: LedgerService,
    private readonly pilotRepository: PilotRepository,
    private readonly recallService: RecallService,
    private readonly vigilService: VigilService,
  ) {}

  getPendingQuestionGroups(candidateProfileId: string): QuestionGroup[] {
    const reviewEntries = this.ledgerService
      .listEntries(candidateProfileId)
      .filter((e) => e.currentLifecycleStage === ApplicationLifecycleStage.NeedsReview);

    const savedAnswers = this.recallService.listAnswers();
    const isAlreadyAnswered = (fieldLabel: string, companyName: string): boolean => {
      const companyLower = companyName.toLowerCase();
      return savedAnswers.some(
        (a) =>
          (a.companyName === null || a.companyName.toLowerCase() === companyLower) &&
          (labelsMatch(a.questionLabel, fieldLabel) || labelsMatch(fieldLabel, a.questionLabel)),
      );
    };

    const jobs: JobPendingQuestions[] = [];
    for (const entry of reviewEntries) {
      if (!entry.pilotRunId) continue;
      const run = this.pilotRepository.findRunById(entry.pilotRunId);
      if (!run) continue; // run is in-memory; skip entries whose run predates a restart
      const labels = (run.fieldsUnanswered ?? [])
        .filter((f) => f.required && f.answer !== '' && !isAlreadyAnswered(f.fieldLabel, entry.companyName))
        .map((f) => ({ label: f.fieldLabel, fieldType: String(f.fieldType), options: f.options }));
      if (labels.length) {
        jobs.push({
          jobListingId: entry.jobListingId,
          companyName: entry.companyName,
          jobTitle: entry.jobTitle,
          applyUrl: entry.applyUrl,
          labels,
        });
      }
    }
    return groupPendingQuestions(jobs);
  }

  answerQuestionGroup(input: AnswerGroupInput): { saved: boolean; requeued: number } {
    // Save once to the answer library — the resolver matches it by label at fill time.
    this.recallService.addAnswer({ questionLabel: input.questionLabel, answerText: input.answerText });

    // Strip the answered question from in-memory NeedsReview runs so it leaves the banner immediately.
    const entries = this.ledgerService.listEntries(input.candidateProfileId);
    for (const entry of entries) {
      if (entry.currentLifecycleStage !== ApplicationLifecycleStage.NeedsReview || !entry.pilotRunId) continue;
      const run = this.pilotRepository.findRunById(entry.pilotRunId);
      if (!run || !run.fieldsUnanswered?.length) continue;
      const filtered = run.fieldsUnanswered.filter(
        (f) => !(labelsMatch(input.questionLabel, f.fieldLabel) || labelsMatch(f.fieldLabel, input.questionLabel)),
      );
      if (filtered.length !== run.fieldsUnanswered.length) {
        this.pilotRepository.saveRun({ ...run, fieldsUnanswered: filtered });
      }
    }

    // Requeue the jobs this answer unblocks so they re-apply with it.
    let requeued = 0;
    for (const jobListingId of input.jobListingIds) {
      const entry = entries.find((e) => e.jobListingId === jobListingId);
      if (!entry) continue;
      const refusal = requeueRefusalReason(entry);
      if (refusal) {
        this.logger.warn(`Skipping requeue for ${entry.jobListingId}: ${refusal}`);
        continue;
      }
      if (entry.blockingContradictions?.length) {
        this.ledgerService.clearBlockingContradictions(entry.applicationTrackerEntryId);
      }
      try {
        this.vigilService.enqueueJob({
          candidateProfileId: input.candidateProfileId,
          jobListingId: entry.jobListingId,
          companyName: entry.companyName,
          jobTitle: entry.jobTitle,
          applyUrl: entry.applyUrl,
          fitScore: null,
        });
        requeued++;
      } catch {
        // already queued — skip
      }
    }
    this.logger.log(
      `Answered "${input.questionLabel}" → saved + requeued ${requeued}/${input.jobListingIds.length} jobs`,
    );
    return { saved: true, requeued };
  }
}
