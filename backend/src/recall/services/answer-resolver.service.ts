import { Injectable, Logger, Optional } from '@nestjs/common';
import { CandidateProfile } from '../../persona/models/candidate-profile.model';
import { EducationEntry } from '../../persona/models/education-entry.model';
import { WorkExperienceEntry } from '../../persona/models/work-experience-entry.model';
import { PersonaService } from '../../persona/services/persona.service';
import { ResolveAnswerInput } from '../interfaces/resolve-answer.interface';
import { AnswerConfidence, ResolvedAnswer } from '../models/resolved-answer.model';
import { RecallRepository } from '../repositories/recall.repository';
import { labelsMatch, normalizeLabel } from '../utils/label-normalize.util';

const COUNTRY_CODE_MAP: Record<string, string> = {
  US: 'United States',
  CA: 'Canada',
  GB: 'United Kingdom',
  AU: 'Australia',
  IN: 'India',
  DE: 'Germany',
  FR: 'France',
  SG: 'Singapore',
};

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const TECH_SUBJECT_PATTERNS: Array<[RegExp, string]> = [
  [/\breact(?:\.js|js)?\b/i, 'react'],
  [/\bnext\.?js\b/i, 'nextjs'],
  [/\btypescript\b/i, 'typescript'],
  [/\bjavascript\b/i, 'javascript'],
  [/\bpython\b/i, 'python'],
  [/\bjava\b(?!script)/i, 'java'],
  [/\bgolang\b|\bgo\b/i, 'go'],
  [/\brust\b/i, 'rust'],
  [/\bc\+\+/i, 'cpp'],
  [/\bc#\b|\b\.net\b/i, 'csharp'],
  [/\bkubernetes\b|\bk8s\b/i, 'kubernetes'],
  [/\bdocker\b/i, 'docker'],
  [/\bterraform\b/i, 'terraform'],
  [/\baws\b/i, 'aws'],
  [/\bazure\b/i, 'azure'],
  [/\bgcp\b|\bgoogle cloud\b/i, 'gcp'],
  [/\bsql\b|\bpostgres/i, 'sql'],
  [/\bgraphql\b/i, 'graphql'],
  [/\bkafka\b/i, 'kafka'],
  [/\bpytorch\b/i, 'pytorch'],
  [/\btensorflow\b/i, 'tensorflow'],
  [/\bangular\b/i, 'angular'],
  [/\bvue\b/i, 'vue'],
  [/\bruby\b/i, 'ruby'],
  [/\bswift\b/i, 'swift'],
  [/\bkotlin\b/i, 'kotlin'],
];

/**
 * Extracts explicit technology/framework subjects from a question label.
 * Prevents saved answers about one technology (e.g. React) from filling
 * questions about another (e.g. Python).
 */
export function extractTechnicalSubjects(label: string): Set<string> {
  const found = new Set<string>();
  const text = (label ?? '').trim();
  for (const [re, canonical] of TECH_SUBJECT_PATTERNS) {
    if (re.test(text)) found.add(canonical);
  }
  return found;
}

export function haveDistinctSubjects(labelA: string, labelB: string): boolean {
  const subjA = extractTechnicalSubjects(labelA);
  const subjB = extractTechnicalSubjects(labelB);
  if (subjA.size === 0 || subjB.size === 0) return false;
  for (const s of subjA) {
    if (subjB.has(s)) return false;
  }
  return true;
}

const NARROW_ASIAN_SUBGROUPS = [
  'east asian',
  'south asian',
  'southeast asian',
  'central asian',
  'west asian',
];

/**
 * CareerOS truthfulness invariant for demographic self-identification:
 * - Never fuzzy-match a broad category (e.g. "Asian") onto a narrower subgroup
 *   ("South Asian", "East Asian", "Southeast Asian").
 * - Protect "Indian" / "Asian Indian" from matching "American Indian or Alaska Native".
 * - Strip ethnicity options when resolving race.
 * - Return null (or "Prefer not to answer" when offered) if ambiguous or unset.
 */
export function matchDemographicOption(
  userValue: string | null | undefined,
  options: string[],
  kind: 'race' | 'gender' | 'veteran' | 'disability' | 'hispanic',
): string | null {
  if (!options || options.length === 0) return userValue?.trim() || null;

  const declineOption =
    options.find((o) => /prefer not|decline|wish not|do not wish/i.test(o)) ?? null;

  const rawVal = (userValue ?? '').trim();
  if (!rawVal) {
    return declineOption;
  }
  const valLow = rawVal.toLowerCase();

  if (kind === 'race') {
    const filteredOptions = options.filter(
      (o) => !/hispanic|latino|latina|latinx/i.test(o) || /not hispanic/i.test(o),
    );

    // Exact match first
    const exact = filteredOptions.find((o) => o.toLowerCase().trim() === valLow);
    if (exact) return exact;

    // Protect broad "asian" from collapsing into a narrower subgroup
    if (valLow === 'asian') {
      const asianGeneral = filteredOptions.filter((o) => {
        const ol = o.toLowerCase();
        if (!ol.includes('asian')) return false;
        return !NARROW_ASIAN_SUBGROUPS.some((sub) => ol.includes(sub));
      });
      if (asianGeneral.length === 1) return asianGeneral[0]!;
      return declineOption;
    }

    // Protect "indian" from "American Indian or Alaska Native"
    if (valLow === 'indian' || valLow === 'south asian') {
      const safe = filteredOptions.filter((o) => {
        const ol = o.toLowerCase();
        if (ol.includes('american indian') || ol.includes('alaska native')) return false;
        return ol.includes(valLow) || (valLow === 'indian' && ol.includes('asian indian'));
      });
      if (safe.length === 1) return safe[0]!;
      return declineOption;
    }

    const matches = filteredOptions.filter((o) => o.toLowerCase().includes(valLow));
    return matches.length === 1 ? matches[0]! : declineOption;
  }

  const exact = options.find((o) => o.toLowerCase().trim() === valLow);
  if (exact) return exact;

  const partial = options.filter((o) => o.toLowerCase().includes(valLow));
  if (partial.length === 1) return partial[0]!;

  return declineOption;
}

type ProfileRule = {
  keywords: string[];
  extract: (profile: CandidateProfile) => string | null;
  maxLabelLength?: number;
};

const PROFILE_RULES: ProfileRule[] = [
  { keywords: ['full name', 'legal name', 'your name', 'candidate name'], extract: (p) => `${p.firstName} ${p.lastName}`.trim() || null },
  { keywords: ['first name', 'first_name', 'firstname', 'given name'], extract: (p) => p.firstName || null },
  { keywords: ['last name', 'last_name', 'lastname', 'family name', 'surname'], extract: (p) => p.lastName || null },
  { keywords: ['email'], maxLabelLength: 40, extract: (p) => p.emailAddress || null },
  { keywords: ['phone', 'mobile', 'telephone', 'cell'], maxLabelLength: 40, extract: (p) => p.phoneNumber },
  { keywords: ['linkedin'], maxLabelLength: 60, extract: (p) => p.linkedInProfileUrl },
  { keywords: ['github'], maxLabelLength: 120, extract: (p) => p.githubProfileUrl },
  { keywords: ['website', 'portfolio', 'personal site'], extract: (p) => p.personalWebsiteUrl },
  { keywords: ['postal code', 'zip code', 'zipcode', 'zip'], maxLabelLength: 30, extract: (p) => p.postalCode ?? null },
  { keywords: ['city', 'current city', 'current location'], maxLabelLength: 35, extract: (p) => p.locationCity },
  { keywords: ['state', 'province', 'region'], maxLabelLength: 35, extract: (p) => p.locationStateOrRegion },
  {
    keywords: ['country'],
    maxLabelLength: 40,
    extract: (p) => COUNTRY_CODE_MAP[p.locationCountryCode] ?? p.locationCountryCode ?? null,
  },
  {
    keywords: ['salary', 'compensation', 'expected salary', 'desired salary'],
    extract: (p) => (p.minimumAnnualSalaryUsd > 0 ? `${p.minimumAnnualSalaryUsd}` : null),
  },
  {
    keywords: ['languages spoken', 'what languages', 'languages'],
    maxLabelLength: 50,
    extract: (p) => (p.languages && p.languages.length > 0 ? p.languages.join(', ') : null),
  },
];

@Injectable()
export class AnswerResolverService {
  private readonly logger = new Logger(AnswerResolverService.name);

  constructor(
    private readonly recallRepository: RecallRepository,
    @Optional() private readonly personaService?: PersonaService,
  ) {}

  resolve(input: ResolveAnswerInput): ResolvedAnswer {
    const { fieldLabel, fieldType, companyName, profile } = input;
    const workExperiences =
      input.workExperiences ??
      (this.personaService ? this.safeGetWork(profile.candidateProfileId) : []);
    const educationEntries =
      input.educationEntries ??
      (this.personaService ? this.safeGetEdu(profile.candidateProfileId) : []);

    // Stage 1 — Candidate profile + resume/work/edu facts
    const profileResult = this.resolveFromProfileAndFacts(
      fieldLabel,
      profile,
      fieldType,
      workExperiences,
      educationEntries,
      input.options,
    );
    if (profileResult) return profileResult;

    // Stage 2 — Generic, non-PII deterministic compliance/application rules
    const ruleResult = this.resolveFromGenericRules(fieldLabel, profile, companyName, input.options);
    if (ruleResult) return ruleResult;

    // Stage 3 — Recall library (with distinctSubjects anti-bleed guard)
    const recallResult = this.resolveFromRecall(fieldLabel, companyName);
    if (recallResult) return recallResult;

    return {
      value: null,
      stage: 'unresolved',
      confidence: 'low',
      sourceKey: null,
      provenance: 'UNKNOWN',
    };
  }

  private safeGetWork(profileId: string): WorkExperienceEntry[] {
    try {
      return this.personaService?.getWorkExperiences(profileId) ?? [];
    } catch {
      return [];
    }
  }

  private safeGetEdu(profileId: string): EducationEntry[] {
    try {
      return this.personaService?.getEducationEntries(profileId) ?? [];
    } catch {
      return [];
    }
  }

  private estimateYearsOfExperience(
    profile: CandidateProfile,
    workExperiences: WorkExperienceEntry[],
  ): number | null {
    if (typeof profile.yearsOfExperience === 'number' && profile.yearsOfExperience >= 0) {
      return profile.yearsOfExperience;
    }
    if (workExperiences.length === 0) return null;

    let totalMonths = 0;
    const now = new Date();
    for (const w of workExperiences) {
      const [sy, sm] = (w.startDateMonthYear || '').split('-').map(Number);
      if (!sy) continue;
      const start = new Date(sy, (sm || 1) - 1, 1);
      let end = now;
      if (!w.isCurrent && w.endDateMonthYear) {
        const [ey, em] = w.endDateMonthYear.split('-').map(Number);
        if (ey) end = new Date(ey, (em || 1) - 1, 1);
      }
      const months = Math.max(
        1,
        (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()),
      );
      totalMonths += months;
    }
    return totalMonths > 0 ? Math.max(1, Math.round(totalMonths / 12)) : null;
  }

  private resolveFromProfileAndFacts(
    fieldLabel: string,
    profile: CandidateProfile,
    fieldType: string,
    workExperiences: WorkExperienceEntry[],
    educationEntries: EducationEntry[],
    options?: string[],
  ): ResolvedAnswer | null {
    const labelLower = fieldLabel.toLowerCase().trim();

    if (fieldType === 'RADIO' || fieldType === 'CHECKBOX') {
      if (fieldType === 'RADIO') {
        const city = (profile.locationCity ?? '').toLowerCase();
        if (city && labelLower.includes(city)) {
          return {
            value: fieldLabel,
            stage: 'profile',
            confidence: 'low',
            sourceKey: 'location_match',
            provenance: 'PROFILE_EXACT',
          };
        }
      }
      return null;
    }

    if (labelLower === 'name' || labelLower === 'preferred name') {
      const value =
        labelLower === 'preferred name'
          ? (profile.firstName ?? '').split(' ')[0] ?? ''
          : `${profile.firstName} ${profile.lastName}`.trim();
      if (!value) return null;
      return {
        value,
        stage: 'profile',
        confidence: 'high',
        sourceKey: labelLower === 'preferred name' ? 'preferred_name' : 'full_name',
        provenance: 'PROFILE_EXACT',
      };
    }

    for (const rule of PROFILE_RULES) {
      const lengthOk = rule.maxLabelLength === undefined || fieldLabel.length <= rule.maxLabelLength;
      if (!lengthOk) continue;

      if (
        (rule.keywords.includes('salary') || rule.keywords.includes('compensation')) &&
        /accept.*(?:salary|compensation|pay)|listed salary range|comfortable.*(?:salary|compensation).*range/i.test(
          labelLower,
        )
      ) {
        continue;
      }

      const matchesKeyword = rule.keywords.some((kw) => {
        const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|\\b)${escaped}(?:\\b|$)`, 'i').test(labelLower);
      });
      if (!matchesKeyword) continue;

      const value = rule.extract(profile);
      if (!value) continue;

      return {
        value,
        stage: 'profile',
        confidence: 'high',
        sourceKey: rule.keywords[0]!,
        provenance: 'PROFILE_EXACT',
      };
    }

    // Dynamic Work Experience facts
    const latestWork = [...workExperiences].sort((a, b) =>
      b.isCurrent === a.isCurrent ? 0 : b.isCurrent ? 1 : -1,
    )[0];
    if (latestWork) {
      if (/^(?:current (?:employer|company)|employer|company name|current workplace)$/i.test(labelLower)) {
        return {
          value: latestWork.companyName,
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'work.companyName',
          provenance: 'RESUME_FACT',
        };
      }
      if (/^(?:current (?:job )?title|current role|current position|job title|title)$/i.test(labelLower)) {
        return {
          value: latestWork.jobTitle,
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'work.jobTitle',
          provenance: 'RESUME_FACT',
        };
      }
    }

    // Dynamic Education facts
    const latestEdu = [...educationEntries].sort(
      (a, b) => (b.graduationYear ?? 0) - (a.graduationYear ?? 0),
    )[0];
    if (latestEdu) {
      if (/^(?:school|university|college|institution|alma mater|college or university)$/i.test(labelLower)) {
        return {
          value: latestEdu.institutionName,
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'edu.institutionName',
          provenance: 'RESUME_FACT',
        };
      }
      if (/highest level of education|highest degree|^(?:degree|degree type|highest.*education)$/i.test(labelLower)) {
        return {
          value: latestEdu.degreeTitle,
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'edu.degreeTitle',
          provenance: 'RESUME_FACT',
        };
      }
      if (/^(?:discipline|major|field of study|area of study)$/i.test(labelLower)) {
        return {
          value: latestEdu.fieldOfStudy,
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'edu.fieldOfStudy',
          provenance: 'RESUME_FACT',
        };
      }
      if (/^end date year$|graduation year|expected graduation/i.test(labelLower) && latestEdu.graduationYear) {
        return {
          value: String(latestEdu.graduationYear),
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'edu.graduationYear',
          provenance: 'RESUME_FACT',
        };
      }
      if (/\bgpa\b/i.test(labelLower) && latestEdu.gpaScore != null) {
        return {
          value: String(latestEdu.gpaScore),
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'edu.gpaScore',
          provenance: 'RESUME_FACT',
        };
      }
    }

    // Dynamic Years-of-Experience (never hardcoded!)
    const yoe = this.estimateYearsOfExperience(profile, workExperiences);
    if (yoe !== null) {
      const ltMatch = fieldLabel.match(/(?:fewer than|less than|under)\s+(\d+)\s+years?.*(?:experience|exp)/i);
      if (ltMatch) {
        const threshold = parseInt(ltMatch[1]!, 10);
        return {
          value: yoe < threshold ? 'Yes' : 'No',
          stage: 'profile',
          confidence: 'medium',
          sourceKey: 'years_threshold_lt',
          provenance: 'RESUME_FACT',
        };
      }
      const gteMatch = fieldLabel.match(/(?:at least|more than|over)\s+(\d+)\s+years?.*(?:experience|exp)/i);
      if (gteMatch) {
        const threshold = parseInt(gteMatch[1]!, 10);
        return {
          value: yoe >= threshold ? 'Yes' : 'No',
          stage: 'profile',
          confidence: 'medium',
          sourceKey: 'years_threshold_gte',
          provenance: 'RESUME_FACT',
        };
      }
      if (
        /years.*(?:industry|professional|work|software|engineering|relevant).*experience|(?:industry|professional|work|software|engineering|relevant).*experience.*years/i.test(
          fieldLabel,
        ) &&
        extractTechnicalSubjects(fieldLabel).size === 0
      ) {
        return {
          value: String(yoe),
          stage: 'profile',
          confidence: 'medium',
          sourceKey: 'yearsOfExperience',
          provenance: 'RESUME_FACT',
        };
      }
    }

    // Work Authorization — NEVER defaults authorizedToWorkInUS to true when unset!
    if (/require.*sponsor|need.*sponsor|visa sponsor|immigration sponsor/i.test(fieldLabel)) {
      const reqSponsor = profile.workAuthorization?.requiresVisaSponsorship;
      if (reqSponsor === true || reqSponsor === false) {
        return {
          value: reqSponsor ? 'Yes' : 'No',
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'workAuth.requiresVisaSponsorship',
          provenance: 'PROFILE_EXACT',
        };
      }
      return null;
    }

    if (/right to work in\s+(?:china|hong kong|singapore|uk|united kingdom|canada|australia|germany|france|japan|india|eu|europe)/i.test(fieldLabel)) {
      if (profile.locationCountryCode === 'US') {
        return {
          value: 'No',
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'workAuth.nonUsWorkAuth',
          provenance: 'PROFILE_EXACT',
        };
      }
      return null;
    }

    if (/authorized.*work|legally.*work|eligible.*work|work authorization/i.test(fieldLabel)) {
      const auth = profile.workAuthorization?.authorizedToWorkInUS;
      if (auth === true || auth === false) {
        return {
          value: auth ? 'Yes' : 'No',
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'workAuth.authorizedToWorkInUS',
          provenance: 'PROFILE_EXACT',
        };
      }
      return null;
    }

    // Demographics (EEO) — strictly from profile.demographics + self-ID safety guard
    const demo = profile.demographics;
    if (/hispanic|latino/i.test(fieldLabel)) {
      if (demo?.hispanicLatino === true || demo?.hispanicLatino === false) {
        const val = demo.hispanicLatino ? 'Yes' : 'No';
        return {
          value: options ? matchDemographicOption(val, options, 'hispanic') : val,
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'demographics.hispanicLatino',
          provenance: 'PROFILE_EXACT',
        };
      }
      const decline = options ? matchDemographicOption(null, options, 'hispanic') : null;
      return decline
        ? { value: decline, stage: 'profile', confidence: 'medium', sourceKey: 'demographics.decline', provenance: 'DETERMINISTIC_RULE' }
        : null;
    }

    if (/race|ethnicity|ethnic/i.test(fieldLabel)) {
      const matched = matchDemographicOption(demo?.raceEthnicity, options ?? [], 'race');
      if (!matched) return null;
      return {
        value: matched,
        stage: 'profile',
        confidence: demo?.raceEthnicity ? 'high' : 'medium',
        sourceKey: demo?.raceEthnicity ? 'demographics.raceEthnicity' : 'demographics.decline',
        provenance: demo?.raceEthnicity ? 'PROFILE_EXACT' : 'DETERMINISTIC_RULE',
      };
    }

    if (/\bgender\b|\bsex\b|^i identify as:?$/i.test(fieldLabel)) {
      const matched = matchDemographicOption(demo?.gender, options ?? [], 'gender');
      if (!matched) return null;
      return {
        value: matched,
        stage: 'profile',
        confidence: demo?.gender ? 'high' : 'medium',
        sourceKey: demo?.gender ? 'demographics.gender' : 'demographics.decline',
        provenance: demo?.gender ? 'PROFILE_EXACT' : 'DETERMINISTIC_RULE',
      };
    }

    if (/pronoun/i.test(fieldLabel) && demo?.pronouns) {
      return {
        value: demo.pronouns,
        stage: 'profile',
        confidence: 'high',
        sourceKey: 'demographics.pronouns',
        provenance: 'PROFILE_EXACT',
      };
    }

    if (/veteran|military service/i.test(fieldLabel)) {
      const matched = matchDemographicOption(demo?.veteranStatus, options ?? [], 'veteran');
      if (!matched) return null;
      return {
        value: matched,
        stage: 'profile',
        confidence: 'medium',
        sourceKey: 'demographics.veteranStatus',
        provenance: demo?.veteranStatus ? 'PROFILE_EXACT' : 'DETERMINISTIC_RULE',
      };
    }

    if (/disability|disabled/i.test(fieldLabel)) {
      const matched = matchDemographicOption(demo?.disabilityStatus, options ?? [], 'disability');
      if (!matched) return null;
      return {
        value: matched,
        stage: 'profile',
        confidence: 'medium',
        sourceKey: 'demographics.disabilityStatus',
        provenance: demo?.disabilityStatus ? 'PROFILE_EXACT' : 'DETERMINISTIC_RULE',
      };
    }

    return null;
  }

  private resolveFromGenericRules(
    fieldLabel: string,
    profile: CandidateProfile,
    _companyName: string,
    _options?: string[],
  ): ResolvedAnswer | null {
    const label = fieldLabel.trim();

    if (/how did you hear|how did you find|referral source|where have you learned about|how you heard about us/i.test(label)) {
      return { value: 'LinkedIn', stage: 'rule', confidence: 'low', sourceKey: 'rule:referral_source', provenance: 'DETERMINISTIC_RULE' };
    }
    if (/^linkedin$/i.test(label)) {
      return { value: 'LinkedIn', stage: 'rule', confidence: 'low', sourceKey: 'rule:source_linkedin', provenance: 'DETERMINISTIC_RULE' };
    }
    if (/cover letter/i.test(label)) {
      return { value: '', stage: 'rule', confidence: 'low', sourceKey: 'rule:cover_letter', provenance: 'DETERMINISTIC_RULE' };
    }
    if (/interviewed.*before|previous.*interview|interview.*before/i.test(label)) {
      return { value: 'No', stage: 'rule', confidence: 'medium', sourceKey: 'rule:prev_interview', provenance: 'DETERMINISTIC_RULE' };
    }
    if (/have you ever.*(?:employed|worked|provided.*contract work)|previously[,\s]+(?:employed|worked)|previous employee|worked.*here.*before|been employed by/i.test(label)) {
      return { value: 'No', stage: 'rule', confidence: 'medium', sourceKey: 'rule:prev_employed', provenance: 'DETERMINISTIC_RULE' };
    }
    if (/AI policy|AI.*(use|assist)|use.*AI|AI.*application|generat.*AI/i.test(label)) {
      return { value: 'No', stage: 'rule', confidence: 'low', sourceKey: 'rule:ai_policy', provenance: 'DETERMINISTIC_RULE' };
    }
    if (/^acknowledge$|by checking this box.*consent|i acknowledge.*terms|^i agree$/i.test(label)) {
      return { value: 'Yes', stage: 'rule', confidence: 'low', sourceKey: 'rule:acknowledge', provenance: 'DETERMINISTIC_RULE' };
    }
    if (/^i (understand|acknowledge|confirm|certify|agree)\b(?=.*(email|next steps|sender|accurate|true|complete|privacy|terms|policy|application))/i.test(label)) {
      return { value: 'Yes', stage: 'rule', confidence: 'high', sourceKey: 'rule:acknowledgment_checkbox', provenance: 'DETERMINISTIC_RULE' };
    }
    if (/prefer.*remote|remote.*prefer|work.*remotely/i.test(label)) {
      return {
        value: profile.isOpenToRemote ? 'Remote' : 'On-site',
        stage: 'rule',
        confidence: 'medium',
        sourceKey: 'rule:remote_pref',
        provenance: 'PROFILE_EXACT',
      };
    }
    if (/earliest.*start|when.*start working|notice period|availability|when can you start|available to start/i.test(label)) {
      if (profile.earliestStartDate) {
        return {
          value: profile.earliestStartDate,
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'profile.earliestStartDate',
          provenance: 'PROFILE_EXACT',
        };
      }
      return {
        value: '2 weeks',
        stage: 'rule',
        confidence: 'low',
        sourceKey: 'rule:notice_period',
        provenance: 'DETERMINISTIC_RULE',
      };
    }
    if (/when can you start a new role|when.*start.*new role/i.test(label)) {
      if (profile.earliestStartDate) {
        return {
          value: profile.earliestStartDate,
          stage: 'profile',
          confidence: 'high',
          sourceKey: 'profile.earliestStartDate',
          provenance: 'PROFILE_EXACT',
        };
      }
      const twoWeeks = new Date(Date.now() + 14 * 86_400_000);
      const formatted = `${String(twoWeeks.getMonth() + 1).padStart(2, '0')}/${String(twoWeeks.getDate()).padStart(2, '0')}/${twoWeeks.getFullYear()}`;
      return {
        value: formatted,
        stage: 'rule',
        confidence: 'low',
        sourceKey: 'rule:start_new_role_date',
        provenance: 'DETERMINISTIC_RULE',
      };
    }
    if (/^start date month$/i.test(label) && MONTH_NAMES.length > 0) {
      return null;
    }

    return null;
  }

  private resolveFromRecall(fieldLabel: string, companyName: string): ResolvedAnswer | null {
    const all = this.recallRepository.findAll();
    const companyLower = companyName.toLowerCase();

    const companyAnswers = all.filter(
      (a) => a.companyName !== null && a.companyName.toLowerCase() === companyLower,
    );
    const standingAnswers = all.filter((a) => a.companyName === null);

    const isSafeMatch = (savedLabel: string): boolean => {
      if (haveDistinctSubjects(savedLabel, fieldLabel)) {
        this.logger.debug(
          `Blocked cross-subject Recall bleed: "${savedLabel}" -> "${fieldLabel}"`,
        );
        return false;
      }
      return labelsMatch(savedLabel, fieldLabel);
    };

    const match =
      companyAnswers.find((a) => isSafeMatch(a.questionLabel)) ??
      standingAnswers.find((a) => isSafeMatch(a.questionLabel)) ??
      this.findMultiWordSubstringMatch(companyAnswers, standingAnswers, fieldLabel);

    if (!match) return null;

    this.recallRepository.incrementUse(match.recallAnswerId);

    return {
      value: match.answerText,
      stage: 'recall',
      confidence: 'high',
      sourceKey: match.recallAnswerId,
      provenance: match.provenance ?? 'USER_SAVED',
    };
  }

  private findMultiWordSubstringMatch(
    companyAnswers: ReturnType<RecallRepository['findAll']>,
    standingAnswers: ReturnType<RecallRepository['findAll']>,
    fieldLabel: string,
  ) {
    const targetNorm = normalizeLabel(fieldLabel);
    if (!targetNorm) return undefined;

    const tryList = (list: typeof companyAnswers) =>
      list.find((a) => {
        if (haveDistinctSubjects(a.questionLabel, fieldLabel)) return false;
        const savedNorm = normalizeLabel(a.questionLabel);
        if (savedNorm.length < 10 || !savedNorm.includes(' ')) return false;
        const escaped = savedNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|\\b)${escaped}(?:\\b|$)`, 'i').test(targetNorm);
      });

    return tryList(companyAnswers) ?? tryList(standingAnswers);
  }
}
