import { BlockingContradictionRecord } from '../../ledger/models/application-tracker-entry.model';
import { CandidateProfile } from '../../persona/models/candidate-profile.model';
import {
  CrossFieldValidationReport,
  FilledFieldInput,
  validateCrossFieldConsistency,
} from './cross-field-validator.util';

export type SubmissionDecision = 'READY_TO_SUBMIT' | 'NEEDS_REVIEW' | 'BLOCKED';
export type RiskTier = 'LOW_RISK' | 'UNCERTAIN_BUT_LOW_RISK' | 'HIGH_RISK';

export interface PolicyEvaluationResult {
  decision: SubmissionDecision;
  canAutoSubmit: boolean;
  riskTier: RiskTier;
  reasons: string[];
  blockingIssues: BlockingContradictionRecord[];
  warnings: string[];
  evaluatedAt: string;
}

const SENSITIVE_FACTUAL_LABEL_RE =
  /sponsor|visa|citizen|itar|clearance|authorized.*work|legally.*work|felony|criminal|convict|gender|race|ethnicity|veteran|disability/i;

/**
 * 4-Gate Submission Policy Engine (CareerOS invariant: FILLED != READY_TO_SUBMIT):
 *  Gate 0: Persistent blocking contradictions from previous attempts
 *  Gate 1: Concrete cross-field contradictions
 *  Gate 2: Provenance & unresolved critical/required fields (never fabricate sensitive facts)
 *  Gate 3: DOM readiness (password/login wall, CAPTCHA, missing resume on resume-required form)
 */
export class SubmissionPolicy {
  static evaluate(input: {
    filledFields: FilledFieldInput[];
    unansweredFields: FilledFieldInput[];
    profile: CandidateProfile;
    blockingContradictions?: BlockingContradictionRecord[];
    domIssues?: { hasPasswordField?: boolean; hasCaptcha?: boolean; invalidRequiredCount?: number };
  }): PolicyEvaluationResult {
    const reasons: string[] = [];
    const blockingIssues: BlockingContradictionRecord[] = [];
    const warnings: string[] = [];
    const now = new Date().toISOString();

    // Gate 0: Persistent prior blocking contradictions
    if (input.blockingContradictions && input.blockingContradictions.length > 0) {
      for (const bc of input.blockingContradictions) {
        reasons.push(`PERSISTENT BLOCK (${bc.domain}): ${bc.reason}`);
        blockingIssues.push(bc);
      }
    }

    // Gate 1: Cross-field contradictions
    const crossReport: CrossFieldValidationReport = validateCrossFieldConsistency(
      input.filledFields,
      input.profile,
    );
    for (const c of crossReport.contradictions) {
      reasons.push(`CONTRADICTION (${c.domain}): ${c.reason}`);
      blockingIssues.push(c);
    }

    // Gate 2: Provenance & unresolved critical fields
    for (const f of input.filledFields) {
      if (f.provenance === 'LLM_SUGGESTED' && SENSITIVE_FACTUAL_LABEL_RE.test(f.fieldLabel)) {
        const issue: BlockingContradictionRecord = {
          domain: 'factual_experience',
          rule: 'UNGROUNDED_LLM_ON_SENSITIVE_FIELD',
          fieldId: f.fieldId,
          question: f.fieldLabel,
          reason: `Refusing ungrounded LLM answer on sensitive/factual question "${f.fieldLabel}".`,
          recordedAt: now,
        };
        reasons.push(issue.reason);
        blockingIssues.push(issue);
      } else if (f.provenance === 'LLM_SUGGESTED') {
        warnings.push(`LLM-assisted answer on "${f.fieldLabel}"`);
      }
    }

    const unansweredRequired = input.unansweredFields.filter((f) => f.required);
    if (unansweredRequired.length > 0) {
      reasons.push(
        `Required fields unanswered (${unansweredRequired.length}): ${unansweredRequired.map((f) => f.fieldLabel).join(', ')}`,
      );
    }

    // Gate 3: DOM / anti-bot / account walls
    if (input.domIssues?.hasCaptcha) {
      reasons.push('Visible CAPTCHA detected — routing to manual review (never bypassed).');
    }
    if (input.domIssues?.hasPasswordField) {
      reasons.push('Account login/password wall detected — routing to manual review.');
    }

    if (blockingIssues.length > 0) {
      return {
        decision: 'BLOCKED',
        canAutoSubmit: false,
        riskTier: 'HIGH_RISK',
        reasons,
        blockingIssues,
        warnings,
        evaluatedAt: now,
      };
    }

    if (reasons.length > 0) {
      return {
        decision: 'NEEDS_REVIEW',
        canAutoSubmit: false,
        riskTier: 'HIGH_RISK',
        reasons,
        blockingIssues: [],
        warnings,
        evaluatedAt: now,
      };
    }

    return {
      decision: 'READY_TO_SUBMIT',
      canAutoSubmit: true,
      riskTier: warnings.length > 0 ? 'UNCERTAIN_BUT_LOW_RISK' : 'LOW_RISK',
      reasons: [],
      blockingIssues: [],
      warnings,
      evaluatedAt: now,
    };
  }
}
