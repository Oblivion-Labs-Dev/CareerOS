import { AnswerProvenance } from './recall-answer.model';

export type AnswerResolutionStage = 'profile' | 'rule' | 'recall' | 'llm_stub' | 'unresolved';
export type AnswerConfidence = 'high' | 'medium' | 'low';

export interface ResolvedAnswer {
  value: string | null;
  stage: AnswerResolutionStage;
  confidence: AnswerConfidence;
  sourceKey: string | null;
  provenance: AnswerProvenance;
}
