import { RecallAnswerScope } from '../enums/recall.enums';
import { RecallAnswer } from '../models/recall-answer.model';

const SEEDED_AT = new Date('2026-11-06T00:00:00Z');

function standing(id: string, questionLabel: string, answerText: string): RecallAnswer {
  return {
    recallAnswerId: id,
    questionLabel,
    answerText,
    scope: RecallAnswerScope.Standing,
    companyName: null,
    useCount: 0,
    createdAtUtc: SEEDED_AT,
    lastUsedAtUtc: null,
  };
}

export const SEEDED_RECALL_ANSWERS: RecallAnswer[] = [
  standing('rca_seed_visa_sponsorship', 'visa sponsorship', 'Yes'),
  standing('rca_seed_gender', 'gender', 'Male'),
  standing('rca_seed_hispanic', 'hispanic', 'No'),
  standing('rca_seed_veteran', 'veteran status', 'I am not a protected veteran'),
  standing('rca_seed_country_code', 'country', 'United States'),
  standing('rca_seed_relocation', 'relocation', 'Yes'),
];
