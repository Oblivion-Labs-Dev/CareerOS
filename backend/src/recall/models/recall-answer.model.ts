import { RecallAnswerScope } from '../enums/recall.enums';

export type AnswerProvenance =
  | 'PROFILE_EXACT'
  | 'RESUME_FACT'
  | 'DETERMINISTIC_RULE'
  | 'USER_SAVED'
  | 'LLM_SUGGESTED'
  | 'UNKNOWN';

export interface RecallAnswer {
  recallAnswerId: string;
  candidateProfileId?: string;
  questionLabel: string;
  answerText: string;
  scope: RecallAnswerScope;
  companyName: string | null;
  provenance?: AnswerProvenance;
  useCount: number;
  createdAtUtc: Date;
  lastUsedAtUtc: Date | null;
}
