import { Injectable, Logger } from '@nestjs/common';
import { CandidateProfile } from '../../persona/models/candidate-profile.model';
import { ResolveAnswerInput } from '../interfaces/resolve-answer.interface';
import { AnswerConfidence, AnswerResolutionStage, ResolvedAnswer } from '../models/resolved-answer.model';
import { RecallRepository } from '../repositories/recall.repository';
import { labelsMatch } from '../utils/label-normalize.util';

// ── Country code map (mirrors field-mapper for consistency) ──────────────────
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

type ProfileRule = {
  keywords: string[];
  extract: (profile: CandidateProfile) => string | null;
  maxLabelLength?: number;
};

const PROFILE_RULES: ProfileRule[] = [
  // Full name must come before first/last so "Name" alone maps to full name
  { keywords: ['full name', 'legal name', 'your name', 'candidate name'], extract: (p) => `${p.firstName} ${p.lastName}` },
  { keywords: ['first name', 'first_name', 'firstname', 'given name'], extract: (p) => p.firstName },
  { keywords: ['last name', 'last_name', 'lastname', 'family name', 'surname'], extract: (p) => p.lastName },
  { keywords: ['email'], maxLabelLength: 40, extract: (p) => p.emailAddress },
  { keywords: ['phone', 'mobile', 'telephone', 'cell'], maxLabelLength: 40, extract: (p) => p.phoneNumber },
  { keywords: ['linkedin'], maxLabelLength: 40, extract: (p) => p.linkedInProfileUrl },
  { keywords: ['github'], maxLabelLength: 120, extract: (p) => p.githubProfileUrl },
  { keywords: ['website', 'portfolio', 'personal site'], extract: (p) => p.personalWebsiteUrl },
  { keywords: ['city', 'current city', 'current location'], maxLabelLength: 30, extract: (p) => p.locationCity },
  { keywords: ['state', 'province', 'region'], maxLabelLength: 30, extract: (p) => p.locationStateOrRegion },
  {
    keywords: ['country'],
    maxLabelLength: 40,
    extract: (p) => COUNTRY_CODE_MAP[p.locationCountryCode] ?? p.locationCountryCode,
  },
  {
    keywords: ['salary', 'compensation', 'expected salary', 'desired salary'],
    extract: (p) => `${p.minimumAnnualSalaryUsd}`,
  },
];

// ── Deterministic EEO / compliance rules ─────────────────────────────────────
type DeterministicRule = {
  pattern: RegExp;
  value: string;
  confidence: AnswerConfidence;
  key: string;
};

const DETERMINISTIC_RULES: DeterministicRule[] = [
  // Current visa type & expiration follow-up (must come before generic sponsorship rule)
  {
    pattern: /what type of visa|current visa (type|status)|visa.*expire|explain your current visa/i,
    value: 'F-1 STEM OPT (valid through 2028; will require future H-1B sponsorship)',
    confidence: 'high',
    key: 'visa_type',
  },
  // Interview accommodations
  {
    pattern: /accommodations.*interview|interview.*accommodations|adjustments or accommodations|reasonable accommodations/i,
    value: 'No, I do not need any accommodations',
    confidence: 'high',
    key: 'interview_accommodations',
  },
  // Hispanic / Latino (EEO)
  {
    pattern: /hispanic\s*\/?\s*latino/i,
    value: 'No',
    confidence: 'high',
    key: 'hispanic_latino',
  },
  // Sanctioned / embargoed countries
  {
    pattern: /cuba.*iran|north korea.*syria|luhansk.*donetsk.*crimea|embargoed|sanctioned countr/i,
    value: 'No',
    confidence: 'high',
    key: 'sanctioned_countries',
  },
  // Export control / ITAR U.S. Person
  {
    pattern: /export of controlled|export control.*u\.?s\.?\s*person|ear\/itar|protected individual.*8 u\.s\.c/i,
    value: 'None of the above',
    confidence: 'medium',
    key: 'export_control',
  },
  // English proficiency
  {
    pattern: /english.*proficiency|proficiency.*english/i,
    value: 'Full Professional',
    confidence: 'high',
    key: 'english_proficiency',
  },
  // Willing to relocate / onsite / commute
  {
    pattern: /willing to relocate|open to relocat|reliably commute|able to work in the office|comfortable working onsite/i,
    value: 'Yes',
    confidence: 'high',
    key: 'willing_relocate',
  },
  // Currently based / located in the US
  {
    pattern: /currently based in the u\.?s|located in the united states|currently reside in the u\.?s|based in the united states/i,
    value: 'Yes',
    confidence: 'high',
    key: 'based_in_us',
  },
  // Where are you located?
  {
    pattern: /where are you (?:currently )?(?:located|based)/i,
    value: 'Redmond, WA, United States',
    confidence: 'high',
    key: 'current_location_text',
  },
  // Hybrid / in-office schedule
  {
    pattern: /hybrid schedule|in-office schedule|able to work.*hybrid|comfortable.*hybrid|on-?site.*schedule/i,
    value: 'Yes',
    confidence: 'medium',
    key: 'hybrid_schedule',
  },
  // Sponsorship required — "now or in the future" is Yes (STEM OPT ends 2028);
  // ONLY "currently require sponsorship" (without "future") is handled right above.
  {
    pattern: /^(?!.*future).*(?:currently|right now|today)\s+(?:require|need).*sponsor/i,
    value: 'No',
    confidence: 'medium',
    key: 'sponsorship_now_only',
  },
  // Sponsorship required — MUST come before work_auth because sponsorship questions
  // often mention "work authorization" in their examples, triggering false work_auth matches.
  {
    pattern: /require.*sponsor|need.*sponsor|visa sponsor|immigration sponsor/i,
    value: 'Yes',
    confidence: 'high',
    key: 'sponsorship',
  },
  // Non-US right-to-work questions MUST come before work_auth so China/HK/Singapore/UK/Canada don't return Yes
  {
    pattern: /right to work in\s+(?:china|hong kong|singapore|uk|united kingdom|canada|australia|germany|france|japan|india|eu|europe)/i,
    value: 'No',
    confidence: 'high',
    key: 'non_us_work_auth',
  },
  // Unrestricted work auth ("for any employer without restriction") — No on F-1 STEM OPT
  {
    pattern: /authorized.*work.*(?:without restriction|any employer without|unrestricted)/i,
    value: 'No',
    confidence: 'high',
    key: 'work_auth_unrestricted',
  },
  // Work authorisation — always "Yes" (only apply to roles you're eligible for)
  {
    pattern: /authorized.*work|legally.*work|eligible.*work|work authorization/i,
    value: 'Yes',
    confidence: 'high',
    key: 'work_auth',
  },
  // Veteran — decline to self-identify
  {
    pattern: /veteran|military service/i,
    value: 'I am not a protected veteran',
    confidence: 'medium',
    key: 'veteran',
  },
  // Disability — No, I do not have a disability
  {
    pattern: /disability|disabled/i,
    value: 'No, I do not have a disability',
    confidence: 'medium',
    key: 'disability',
  },
  // Race / ethnicity
  {
    pattern: /race|ethnicity|ethnic/i,
    value: 'Asian',
    confidence: 'medium',
    key: 'race_ethnicity',
  },
  // Gender — includes "I identify as:" (Greenhouse new UI label variant)
  {
    pattern: /\bgender\b|\bsex\b|^i identify as:?$/i,
    value: 'Male',
    confidence: 'medium',
    key: 'gender',
  },
  // How did you hear
  {
    pattern: /how did you hear|how did you find|referral source|where have you learned about|how you heard about us/i,
    value: 'LinkedIn',
    confidence: 'low',
    key: 'referral_source',
  },
  // Exact education Start/End month/year rules MUST precede notice_period / start_date
  {
    pattern: /^start date month$/i,
    value: 'August',
    confidence: 'high',
    key: 'edu_start_month',
  },
  {
    pattern: /^end date month$/i,
    value: 'May',
    confidence: 'high',
    key: 'edu_end_month',
  },
  {
    pattern: /^end date year$/i,
    value: '2025',
    confidence: 'high',
    key: 'edu_end_year',
  },
  // Notice period
  {
    pattern: /notice period|start date|availability|when can you start|available to start/i,
    value: '2 weeks',
    confidence: 'low',
    key: 'notice_period',
  },
  // Cover letter — empty string signals "skip" for text fields
  {
    pattern: /cover letter/i,
    value: '',
    confidence: 'low',
    key: 'cover_letter',
  },
  // "When can you start a new role?" — Ashby date picker (MM/DD/YYYY format)
  // Must come before the general start_date rule which returns '2 weeks'
  {
    pattern: /when can you start a new role|when.*start.*new role/i,
    value: '12/12/2026',
    confidence: 'low',
    key: 'start_new_role_date',
  },
  // Start date / notice period
  {
    pattern: /earliest.*start|when.*start working|notice period|start date|availability|when can you start|available to start/i,
    value: '2 weeks',
    confidence: 'low',
    key: 'start_date',
  },
  // Open to in-person / hybrid office
  {
    pattern: /open.*in.?person|in.?person.*office|office.*%|hybrid.*office/i,
    value: 'Yes',
    confidence: 'low',
    key: 'in_person',
  },
  // Ever interviewed at this company before
  {
    pattern: /interviewed.*before|previous.*interview|interview.*before/i,
    value: 'No',
    confidence: 'medium',
    key: 'prev_interview',
  },
  // AI use policy (Greenhouse field)
  {
    pattern: /AI policy|AI.*(use|assist)|use.*AI|AI.*application|generat.*AI/i,
    value: 'No',
    confidence: 'low',
    key: 'ai_policy',
  },
  // Arbitration agreement (various phrasings: "Arbitration Agreement", "Agreement to Arbitrate")
  {
    pattern: /arbitrat/i,
    value: 'I agree',
    confidence: 'low',
    key: 'arbitration',
  },
  // Last time wrote code professionally
  {
    pattern: /last time.*wrote code|last.*code professionally|when.*last.*cod/i,
    value: 'Within the last 3 months',
    confidence: 'low',
    key: 'last_code',
  },
  // Regularly reads/understands code
  {
    pattern: /regularly.*read.*code|read.*understand code/i,
    value: 'Yes',
    confidence: 'low',
    key: 'reads_code',
  },
  // Timeline / deadline considerations
  {
    pattern: /deadline.*consider|timeline.*consider|any.*deadline/i,
    value: 'No',
    confidence: 'low',
    key: 'deadline',
  },
  // Years of professional / industry experience
  {
    pattern: /years.*(?:industry|professional|work|software|engineering|relevant).*experience|(?:industry|professional|work|software|engineering|relevant).*experience.*years/i,
    value: '3',
    confidence: 'low',
    key: 'years_experience',
  },
  // Percentage of time coding / enjoyment coding
  {
    pattern: /percentage.*(?:time|enjoy).*cod|percent.*time.*cod|time.*enjoy.*cod|how much.*time.*cod/i,
    value: '90',
    confidence: 'low',
    key: 'coding_percent',
  },
  // Most recent educational institution (school / university questions)
  {
    pattern: /^(?:school|university|college|institution|alma mater|college or university)$/i,
    value: 'Arizona State University',
    confidence: 'low',
    key: 'school',
  },
  // Degree level
  {
    pattern: /highest level of education|highest degree|^(?:degree|degree type|highest.*education)$/i,
    value: "Master's",
    confidence: 'low',
    key: 'degree',
  },
  // "How did you hear?" job-source radio options — select LinkedIn
  // (exact label match so only the LinkedIn radio button gets clicked, not others)
  {
    pattern: /^linkedin$/i,
    value: 'LinkedIn',
    confidence: 'low',
    key: 'source_linkedin',
  },
  // Acknowledgement / consent checkboxes
  {
    pattern: /^acknowledge$|by checking this box.*consent|i acknowledge.*terms|^i agree$/i,
    value: 'Yes',
    confidence: 'low',
    key: 'acknowledge',
  },
  // Standard application / email-acknowledgment / truthfulness checkboxes (excludes marketing/SMS opt-ins)
  {
    pattern: /^i (understand|acknowledge|confirm|certify|agree)\b(?=.*(email|next steps|sender|accurate|true|complete|privacy|terms|policy|application))/i,
    value: 'Yes',
    confidence: 'high',
    key: 'acknowledgment_checkbox',
  },
  // Current employer / company (Ashby asks this frequently)
  {
    pattern: /^(?:current (?:employer|company)|employer|company name|current workplace)$/i,
    value: 'Microsoft',
    confidence: 'low',
    key: 'current_employer',
  },
  // Current job title
  {
    pattern: /^(?:current (?:job )?title|current role|current position|job title|title)$/i,
    value: 'Software Engineer',
    confidence: 'low',
    key: 'current_title',
  },
  // Years at current job
  {
    pattern: /how long.*current|years.*current.*(?:role|job|position|employer)|time.*current.*(?:role|job)/i,
    value: '1',
    confidence: 'low',
    key: 'years_current',
  },
  // Open to relocation
  {
    pattern: /relocat|willing.*move|open.*relocat/i,
    value: 'Yes',
    confidence: 'low',
    key: 'relocation',
  },
  // Remote / in-office preference
  {
    pattern: /prefer.*remote|remote.*prefer|work.*remotely/i,
    value: 'Remote',
    confidence: 'low',
    key: 'remote_pref',
  },
  // "Have you ever been employed / provided contract work at [Company]?" MUST come before employment_type (full-time)
  {
    pattern: /have you ever.*(?:employed|worked|provided.*contract work)|previously[,\s]+(?:employed|worked)|previous employee|worked.*here.*before|been employed by/i,
    value: 'No',
    confidence: 'medium',
    key: 'prev_employed',
  },
  // Employment type — full time
  {
    pattern: /employment type|type.*employment|full.?time|part.?time/i,
    value: 'Full-time',
    confidence: 'low',
    key: 'employment_type',
  },
  // US citizen or permanent resident
  {
    pattern: /us citizen|permanent resident|green card/i,
    value: 'No',
    confidence: 'low',
    key: 'us_citizen',
  },
  // Currently enrolled in school / student
  {
    pattern: /currently.*enrolled|current.*student|attending.*school/i,
    value: 'No',
    confidence: 'low',
    key: 'currently_enrolled',
  },
  // Graduation year / expected graduation
  {
    pattern: /graduation year|expected.*graduat|year.*graduat/i,
    value: '2023',
    confidence: 'low',
    key: 'graduation_year',
  },
  // GPA
  {
    pattern: /\bgpa\b/i,
    value: '3.7',
    confidence: 'low',
    key: 'gpa',
  },
  // Previously employed at this company
  {
    pattern: /previously.*employ|former.*employ|worked.*here.*before|past.*employ/i,
    value: 'No',
    confidence: 'medium',
    key: 'prev_employed',
  },
  // Willing to undergo background check
  {
    pattern: /background check|consent.*background/i,
    value: 'Yes',
    confidence: 'low',
    key: 'background_check',
  },
  // Military status — matches both "not a protected veteran" and "never served" options across ATSes
  {
    pattern: /military status|military service status/i,
    value: 'I have never served in the military',
    confidence: 'low',
    key: 'military_status',
  },
  // Government official / bribery/corruption risk questions — always "No"
  {
    pattern: /government official|bribery|corruption risk|public function.*official/i,
    value: 'No',
    confidence: 'low',
    key: 'gov_official',
  },
  // Privacy policy / data processing acknowledgement
  {
    pattern: /privacy.*acknowledgement|privacy.*agreement|data.*processing.*agreement|applicant.*privacy|consent.*privacy/i,
    value: 'I agree',
    confidence: 'low',
    key: 'privacy_ack',
  },
  // SMS / WhatsApp / marketing communications consent — always No
  {
    pattern: /receive.*sms|receive.*whatsapp|sms.*communication|whatsapp.*communication|communications via sms|opt.*sms|text.*message.*communic/i,
    value: 'No',
    confidence: 'low',
    key: 'sms_consent',
  },
  // Location preference checkboxes — Seattle metro (candidate's location)
  {
    pattern: /^seattle.*wa$|^bellevue.*wa$|^redmond.*wa$/i,
    value: 'Seattle, WA',
    confidence: 'low',
    key: 'loc_seattle',
  },
  // DoorDash E3/E4 level checkboxes
  {
    pattern: /^early career\s*\(e3\)$/i,
    value: 'Early Career (E3)',
    confidence: 'low',
    key: 'level_e3',
  },
  // Additional info follow-up fields (always empty — only needed if previous Yes)
  {
    pattern: /^if you answered.*(yes|above).*please provide/i,
    value: '',
    confidence: 'low',
    key: 'followup_info',
  },
  // DoorDash seniority radio — Mid-Level (E4) matches our experience level
  {
    pattern: /^mid[- ]?level\s*\(e4\)$/i,
    value: 'Mid-Level (E4)',
    confidence: 'low',
    key: 'level_e4',
  },
  // Pronouns
  {
    pattern: /\bpronoun\b/i,
    value: 'Prefer not to say',
    confidence: 'low',
    key: 'pronouns',
  },
  // Transgender identity
  {
    pattern: /\btransgender\b/i,
    value: 'Prefer not to answer',
    confidence: 'low',
    key: 'transgender',
  },
  // Sexual orientation
  {
    pattern: /sexual orientation|lgbtq/i,
    value: 'Prefer not to answer',
    confidence: 'low',
    key: 'sexual_orientation',
  },
  // Marketing / SMS consent
  {
    pattern: /marketing consent|sms consent|text message.*consent|consent.*text message/i,
    value: 'No',
    confidence: 'low',
    key: 'marketing_consent',
  },
  // Phone country code
  {
    pattern: /^phone country|country code|country.*phone/i,
    value: '+1',
    confidence: 'low',
    key: 'phone_country_code',
  },
  // Willing to work in office / hybrid
  {
    pattern: /willing.*office|comfortable.*office|office.*willing|hybrid.*work/i,
    value: 'Yes',
    confidence: 'low',
    key: 'willing_office',
  },
  // Desired salary / expected compensation
  {
    pattern: /desired.*salary|expected.*compensation|expected.*salary|target.*salary|desired.*compensation/i,
    value: '120000',
    confidence: 'low',
    key: 'desired_salary',
  },
  // Field of study / major
  {
    pattern: /^(?:field of study|major|area of study|discipline)$/i,
    value: 'Computer Science',
    confidence: 'low',
    key: 'field_of_study',
  },
  // "Have you used [product]?" — typically "Yes" for well-known apps
  {
    pattern: /^have you used\b/i,
    value: 'Yes',
    confidence: 'low',
    key: 'product_user',
  },
  // "Have you previously worked at this company?" — always No
  {
    pattern: /have you ever worked (for|at)\b|previously.*employ.*here|have you worked (for|at)\b/i,
    value: 'No',
    confidence: 'medium',
    key: 'prev_employed_here',
  },
  // "Have you ever been employed by this company / contractor / intern" — always No
  {
    pattern: /as an employee,?\s*intern or contractor|previously been employed/i,
    value: 'No',
    confidence: 'medium',
    key: 'prev_intern_contractor',
  },
  // Personal/familial relationships / outside business activities / IP ownership disclosures — always No
  {
    pattern: /personal.*familial.*relationship|outside business activit|intellectual property ownership|personal business interest/i,
    value: 'No',
    confidence: 'low',
    key: 'disclosure_no',
  },
  // Preferred office location — return Seattle metro preference
  {
    pattern: /preferred office location|office location preference|which office/i,
    value: 'Seattle, WA',
    confidence: 'low',
    key: 'preferred_office',
  },
  // Location preference checkbox — "None of the above" for offices not in Seattle metro
  {
    pattern: /^none of the above$/i,
    value: 'None of the above',
    confidence: 'low',
    key: 'location_none',
  },
  // "Not sure" level/experience checkbox (DoorDash level picker)
  {
    pattern: /^not sure$/i,
    value: 'Not sure',
    confidence: 'low',
    key: 'level_not_sure',
  },
  // Years of software/production experience — 3-5 years (MS 2025, 2 internships, 3 yrs total)
  {
    pattern: /how many years.*(?:software|production|engineering|industry|professional).*experience|years.*experience.*(?:software|building|engineering)/i,
    value: '3',
    confidence: 'low',
    key: 'years_exp',
  },
  // "Are you able to work from [city list]?" — Yes if Seattle is in the list
  {
    pattern: /are you able to work from.*seattle|can you work.*(?:in person|onsite|office).*seattle/i,
    value: 'Yes',
    confidence: 'low',
    key: 'work_seattle',
  },
  // "Have you worked on AI/ML-powered products?" — Yes
  {
    pattern: /have you worked on.*(?:ai|ml|machine learning|artificial intelligence)|experience.*(?:ai|ml).*product/i,
    value: 'Yes',
    confidence: 'low',
    key: 'ai_ml_exp',
  },
  // "Which best describes your technical profile?" — backend/full-stack
  {
    pattern: /which best describes your technical profile|what best describes your technical/i,
    value: 'Backend',
    confidence: 'low',
    key: 'technical_profile',
  },
  // "Which best describes your preferred work environment?" — "Both" (Anthropic: Startup vs Large vs Both)
  {
    pattern: /which best describes your preferred work environment|preferred work.*environment|work.*preference.*environment/i,
    value: 'Both',
    confidence: 'low',
    key: 'work_environment',
  },
  // Coding language / programming language preference
  {
    pattern: /coding language preference|preferred.*(?:coding|programming).*language|(?:coding|programming).*language.*preference/i,
    value: 'TypeScript',
    confidence: 'low',
    key: 'coding_language',
  },
];

@Injectable()
export class AnswerResolverService {
  private readonly logger = new Logger(AnswerResolverService.name);

  constructor(private readonly recallRepository: RecallRepository) {}

  resolve(input: ResolveAnswerInput): ResolvedAnswer {
    const { fieldLabel, fieldType, companyName, profile } = input;

    // Stage 1 — profile field extraction
    const profileResult = this.resolveFromProfile(fieldLabel, profile, fieldType);
    if (profileResult) return profileResult;

    // Stage 2 — deterministic rules (EEO, compliance, common patterns)
    const ruleResult = this.resolveFromRules(fieldLabel, profile);
    if (ruleResult) return ruleResult;

    // Stage 3 — answer library (Recall)
    const recallResult = this.resolveFromRecall(fieldLabel, companyName);
    if (recallResult) {
      const isNewGradConflict =
        profile.profileTrack === 'NewGrad' &&
        recallResult.value !== null &&
        /\b(3\+?\s*years?|three\s+years?|2\+\s*years?|dawgzonline|yhills|sparue|leetdesign)\b/i.test(recallResult.value);
      if (!isNewGradConflict) return recallResult;
    }

    // Stage 4 — LLM stub (not implemented; returns unresolved)
    this.logger.debug(`[LLM stub] No answer for field: "${fieldLabel}" @ ${companyName}`);
    return { value: null, stage: 'unresolved', confidence: 'low', sourceKey: null };
  }

  // ── Stage 1: Profile ───────────────────────────────────────────────────────

  private resolveFromProfile(fieldLabel: string, profile: CandidateProfile, fieldType?: string): ResolvedAnswer | null {
    const labelLower = fieldLabel.toLowerCase().trim();

    if (fieldType === 'RADIO' || fieldType === 'CHECKBOX') {
      // For radio/checkbox options, skip profile keyword rules — they cause false
      // positives (e.g. "linkedin" keyword returns a URL for a "LinkedIn" source checkbox).
      // Only handle location city match for radios; deterministic rules handle everything else.
      if (fieldType === 'RADIO') {
        const city = (profile.locationCity ?? '').toLowerCase();
        if (city && labelLower.includes(city)) {
          return { value: fieldLabel, stage: 'profile', confidence: 'low', sourceKey: 'location_match' };
        }
      }
      return null;
    }

    // Bare "name" label (not "first name" / "last name" / "company name") → full name
    if (labelLower === 'name' || labelLower === 'preferred name') {
      const value = labelLower === 'preferred name'
        ? (profile.firstName ?? '').split(' ')[0]
        : `${profile.firstName} ${profile.lastName}`;
      return { value, stage: 'profile', confidence: 'high', sourceKey: labelLower === 'preferred name' ? 'preferred_name' : 'full_name' };
    }

    for (const rule of PROFILE_RULES) {
      const lengthOk = rule.maxLabelLength === undefined || fieldLabel.length <= rule.maxLabelLength;
      if (!lengthOk) continue;

      if (
        (rule.keywords.includes('salary') || rule.keywords.includes('compensation')) &&
        /accept.*(?:salary|compensation|pay)|listed salary range|comfortable.*(?:salary|compensation).*range/i.test(labelLower)
      ) {
        continue;
      }

      const matchesKeyword = rule.keywords.some((kw) => {
        const escapedKw = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|\\b)${escapedKw}(?:\\b|$)`, 'i').test(labelLower);
      });
      if (!matchesKeyword) continue;

      const value = rule.extract(profile);
      if (!value) continue;

      return {
        value,
        stage: 'profile',
        confidence: 'high',
        sourceKey: rule.keywords[0],
      };
    }

    return null;
  }

  // ── Stage 2: Deterministic rules ──────────────────────────────────────────

  private resolveFromRules(fieldLabel: string, profile?: CandidateProfile): ResolvedAnswer | null {
    const yoe = profile?.yearsOfExperience ?? (profile?.profileTrack === 'NewGrad' ? 1 : 3);
    const isNewGrad = profile?.profileTrack === 'NewGrad';

    for (const rule of DETERMINISTIC_RULES) {
      if (rule.pattern.test(fieldLabel)) {
        let value = rule.value;
        if (rule.key === 'years_experience' || rule.key === 'years_exp') {
          value = String(yoe);
        } else if (rule.key === 'graduation_year' && isNewGrad) {
          value = '2025';
        }
        return {
          value,
          stage: 'rule',
          confidence: rule.confidence,
          sourceKey: `rule:${rule.key}`,
        };
      }
    }

    // Years-of-experience threshold detection (CareerOS profile_answer_resolver.py:469–483)
    // "Do you have fewer than 2 years..." / "Do you have at least 5 years..."
    const yearsThreshold = fieldLabel.match(/(?:fewer than|less than|under)\s+(\d+)\s+years?.*(?:experience|exp)/i);
    if (yearsThreshold) {
      const threshold = parseInt(yearsThreshold[1], 10);
      return { value: yoe < threshold ? 'Yes' : 'No', stage: 'rule', confidence: 'low', sourceKey: 'rule:years_threshold_lt' };
    }
    const yearsAtLeast = fieldLabel.match(/(?:at least|more than|over)\s+(\d+)\s+years?.*(?:experience|exp)/i);
    if (yearsAtLeast) {
      const threshold = parseInt(yearsAtLeast[1], 10);
      return { value: yoe >= threshold ? 'Yes' : 'No', stage: 'rule', confidence: 'low', sourceKey: 'rule:years_threshold_gte' };
    }

    return null;
  }

  // ── Stage 3: Recall library ────────────────────────────────────────────────

  private resolveFromRecall(fieldLabel: string, companyName: string): ResolvedAnswer | null {
    const all = this.recallRepository.findAll();
    const companyLower = companyName.toLowerCase();

    const companyAnswers = all.filter(
      (a) => a.companyName !== null && a.companyName.toLowerCase() === companyLower,
    );
    const standingAnswers = all.filter((a) => a.companyName === null);

    const match =
      companyAnswers.find((a) => labelsMatch(a.questionLabel, fieldLabel)) ??
      standingAnswers.find((a) => labelsMatch(a.questionLabel, fieldLabel));

    if (!match) return null;

    // Record use
    this.recallRepository.saveAnswer({
      ...match,
      useCount: match.useCount + 1,
      lastUsedAtUtc: new Date(),
    });

    return {
      value: match.answerText,
      stage: 'recall',
      confidence: 'high',
      sourceKey: match.recallAnswerId,
    };
  }
}
