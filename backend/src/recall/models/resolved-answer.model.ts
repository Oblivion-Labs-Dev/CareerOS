export type AnswerResolutionStage = 'profile' | 'rule' | 'recall' | 'llm_stub' | 'unresolved';
export type AnswerConfidence = 'high' | 'medium' | 'low';

export interface ResolvedAnswer {
  value: string | null;
  stage: AnswerResolutionStage;
  confidence: AnswerConfidence;
  sourceKey: string | null;  // e.g. 'firstName', 'rule:work_auth', 'rcl_xxx'
}
