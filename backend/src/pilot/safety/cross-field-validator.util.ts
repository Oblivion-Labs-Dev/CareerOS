import { CandidateProfile } from '../../persona/models/candidate-profile.model';
import { BlockingContradictionRecord } from '../../ledger/models/application-tracker-entry.model';

export interface FilledFieldInput {
  fieldId: string;
  fieldLabel: string;
  answer: string | null;
  provenance?: string;
  required?: boolean;
}

export interface CrossFieldValidationReport {
  hasBlockingContradiction: boolean;
  contradictions: BlockingContradictionRecord[];
}

export function validateCrossFieldConsistency(
  fields: FilledFieldInput[],
  profile: CandidateProfile,
): CrossFieldValidationReport {
  const contradictions: BlockingContradictionRecord[] = [];
  const now = new Date().toISOString();

  const authField = fields.find((f) =>
    /authorized.*work|legally.*work|eligible.*work/i.test(f.fieldLabel) &&
    !/right to work in\s+(?:china|uk|canada|india|japan|europe)/i.test(f.fieldLabel),
  );
  const sponsorField = fields.find((f) => /require.*sponsor|need.*sponsor|visa sponsor/i.test(f.fieldLabel));

  // 1. Visa / work authorization contradiction against user profile
  if (
    authField?.answer &&
    profile.workAuthorization?.authorizedToWorkInUS === false &&
    /^yes$/i.test(authField.answer.trim())
  ) {
    contradictions.push({
      domain: 'visa_work_auth',
      rule: 'WORK_AUTH_PROFILE_MISMATCH',
      fieldId: authField.fieldId,
      question: authField.fieldLabel,
      reason: 'Form filled "Yes" for work authorization, but candidate profile says not authorized.',
      recordedAt: now,
    });
  }

  if (
    sponsorField?.answer &&
    profile.workAuthorization?.requiresVisaSponsorship === true &&
    /^no$/i.test(sponsorField.answer.trim())
  ) {
    contradictions.push({
      domain: 'visa_work_auth',
      rule: 'SPONSORSHIP_PROFILE_MISMATCH',
      fieldId: sponsorField.fieldId,
      question: sponsorField.fieldLabel,
      reason: 'Form filled "No" for sponsorship, but candidate profile states sponsorship is required.',
      recordedAt: now,
    });
  }

  // 2. Citizenship / ITAR contradiction
  const itarField = fields.find((f) =>
    /\bu\.?s\.?\s*citizen\b|\bitar\b|\bexport control\b|\bsecurity clearance\b/i.test(f.fieldLabel),
  );
  if (
    itarField?.answer &&
    /^yes$/i.test(itarField.answer.trim()) &&
    profile.workAuthorization?.requiresVisaSponsorship === true
  ) {
    contradictions.push({
      domain: 'legal_acknowledgement',
      rule: 'CITIZENSHIP_ITAR_CONTRADICTION',
      fieldId: itarField.fieldId,
      question: itarField.fieldLabel,
      reason: 'Form answered "Yes" to US citizenship/ITAR requirement while profile requires visa sponsorship.',
      recordedAt: now,
    });
  }

  // 3. Expected salary contradiction (if answered lower than user's stated minimum by > 30%)
  const salaryField = fields.find((f) =>
    /(?:expected|desired)\s*(?:annual\s+|base\s+|total\s+)?(?:salary|compensation)/i.test(f.fieldLabel) &&
    !/accept|range/i.test(f.fieldLabel),
  );
  if (salaryField?.answer && profile.minimumAnnualSalaryUsd > 0) {
    const num = parseInt(salaryField.answer.replace(/[^0-9]/g, ''), 10);
    if (num > 1000 && num < profile.minimumAnnualSalaryUsd * 0.7) {
      contradictions.push({
        domain: 'compensation',
        rule: 'SALARY_BELOW_MINIMUM',
        fieldId: salaryField.fieldId,
        question: salaryField.fieldLabel,
        reason: `Filled salary ($${num}) is >30% below candidate minimum ($${profile.minimumAnnualSalaryUsd}).`,
        recordedAt: now,
      });
    }
  }

  // 4. Demographic contradiction (if user explicitly set gender/race and form has conflicting value)
  if (profile.demographics?.gender) {
    const genderField = fields.find((f) => /\bgender\b|\bsex\b/i.test(f.fieldLabel));
    if (
      genderField?.answer &&
      !/prefer not|decline/i.test(genderField.answer) &&
      profile.demographics.gender.toLowerCase() === 'male' &&
      /female|woman/i.test(genderField.answer)
    ) {
      contradictions.push({
        domain: 'demographics',
        rule: 'GENDER_CONTRADICTION',
        fieldId: genderField.fieldId,
        question: genderField.fieldLabel,
        reason: `Gender answer "${genderField.answer}" contradicts profile "${profile.demographics.gender}".`,
        recordedAt: now,
      });
    }
  }

  return {
    hasBlockingContradiction: contradictions.length > 0,
    contradictions,
  };
}
