import { Injectable, NotFoundException } from '@nestjs/common';
import { RecallAnswerScope } from '../enums/recall.enums';
import { AddRecallAnswerInput } from '../interfaces/add-recall-answer.interface';
import { RecallAnswer } from '../models/recall-answer.model';
import { RecallRepository } from '../repositories/recall.repository';
import { generateRecallAnswerId } from '../utils/recall-id.util';
import { labelsMatch } from '../utils/label-normalize.util';

@Injectable()
export class RecallService {
  constructor(private readonly recallRepository: RecallRepository) {}

  addAnswer(input: AddRecallAnswerInput): RecallAnswer {
    const companyName = input.companyName?.trim() || null;
    const existing = this.recallRepository.findAll().find(
      (a) =>
        (a.companyName ?? '').toLowerCase() === (companyName ?? '').toLowerCase() &&
        a.questionLabel.trim().toLowerCase() === input.questionLabel.trim().toLowerCase(),
    );
    if (existing) {
      return this.recallRepository.saveAnswer({
        ...existing,
        questionLabel: input.questionLabel.trim(),
        answerText: input.answerText,
        scope: companyName ? RecallAnswerScope.Company : RecallAnswerScope.Standing,
        companyName,
      });
    }
    const answer: RecallAnswer = {
      recallAnswerId: generateRecallAnswerId(),
      questionLabel: input.questionLabel.trim(),
      answerText: input.answerText,
      scope: companyName ? RecallAnswerScope.Company : RecallAnswerScope.Standing,
      companyName,
      useCount: 0,
      createdAtUtc: new Date(),
      lastUsedAtUtc: null,
    };
    return this.recallRepository.saveAnswer(answer);
  }

  updateAnswer(
    recallAnswerId: string,
    patch: Partial<{ questionLabel: string; answerText: string; companyName: string | null }>,
  ): RecallAnswer {
    const existing = this.getAnswerById(recallAnswerId);
    const companyName =
      patch.companyName !== undefined
        ? patch.companyName?.trim() || null
        : existing.companyName;
    const updated: RecallAnswer = {
      ...existing,
      questionLabel: patch.questionLabel !== undefined ? patch.questionLabel.trim() : existing.questionLabel,
      answerText: patch.answerText !== undefined ? patch.answerText : existing.answerText,
      companyName,
      scope: companyName ? RecallAnswerScope.Company : RecallAnswerScope.Standing,
    };
    return this.recallRepository.saveAnswer(updated);
  }

  getAnswerById(recallAnswerId: string): RecallAnswer {
    const answer = this.recallRepository.findById(recallAnswerId);
    if (!answer) throw new NotFoundException(`RecallAnswer ${recallAnswerId} not found`);
    return answer;
  }

  listAnswers(): RecallAnswer[] {
    return this.recallRepository.findAll();
  }

  deleteAnswer(recallAnswerId: string): void {
    const deleted = this.recallRepository.deleteById(recallAnswerId);
    if (!deleted) throw new NotFoundException(`RecallAnswer ${recallAnswerId} not found`);
  }

  /**
   * Looks up the best matching answer for a field label + company.
   * Priority: exact company-specific → exact standing → substring company-specific → substring standing
   */
  lookup(fieldLabel: string, companyName: string): RecallAnswer | null {
    const all = this.recallRepository.findAll();
    const companyLower = companyName.toLowerCase();

    const companyAnswers = all.filter(
      (a) => a.companyName !== null && a.companyName.toLowerCase() === companyLower,
    );
    const standingAnswers = all.filter((a) => a.companyName === null);

    // Exact company-specific
    const exactCompany = companyAnswers.find((a) => labelsMatch(a.questionLabel, fieldLabel));
    if (exactCompany) return this.recordUse(exactCompany);

    // Exact standing
    const exactStanding = standingAnswers.find((a) => labelsMatch(a.questionLabel, fieldLabel));
    if (exactStanding) return this.recordUse(exactStanding);

    return null;
  }

  private recordUse(answer: RecallAnswer): RecallAnswer {
    const updated: RecallAnswer = {
      ...answer,
      useCount: answer.useCount + 1,
      lastUsedAtUtc: new Date(),
    };
    return this.recallRepository.saveAnswer(updated);
  }
}
