import { RecallAnswerScope } from '../enums/recall.enums';

export interface RecallAnswer {
  recallAnswerId: string;
  questionLabel: string;
  answerText: string;
  scope: RecallAnswerScope;
  companyName: string | null;
  useCount: number;
  createdAtUtc: Date;
  lastUsedAtUtc: Date | null;
}
