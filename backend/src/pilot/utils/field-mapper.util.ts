import { CandidateProfile } from '../../persona/models/candidate-profile.model';
import { FormField } from '../models/form-field.model';
import { FormFieldType } from '../enums/pilot.enums';

type RawField = Omit<FormField, 'personaFieldMapped' | 'answer'>;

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

const LABEL_RULES: Array<{
  keywords: string[];
  personaField: keyof CandidateProfile;
  maxLabelLength?: number;
  format?: (val: unknown) => string | null;
}> = [
  { keywords: ['first name', 'first_name', 'firstname'], personaField: 'firstName' },
  { keywords: ['last name', 'last_name', 'lastname'], personaField: 'lastName' },
  { keywords: ['email'], personaField: 'emailAddress' },
  { keywords: ['phone', 'mobile', 'telephone'], personaField: 'phoneNumber' },
  { keywords: ['linkedin'], personaField: 'linkedInProfileUrl' },
  { keywords: ['github'], personaField: 'githubProfileUrl' },
  { keywords: ['website', 'portfolio', 'personal site'], personaField: 'personalWebsiteUrl' },
  // 'location' intentionally excluded — it substring-matches 'relocation' and misfires
  { keywords: ['city', 'current city'], personaField: 'locationCity' },
  {
    // maxLabelLength guards against 'country' matching inside long visa/sponsorship questions
    keywords: ['country'],
    personaField: 'locationCountryCode',
    maxLabelLength: 40,
    format: (val) => (typeof val === 'string' ? (COUNTRY_CODE_MAP[val] ?? val) : null),
  },
  {
    keywords: ['salary', 'compensation', 'expected salary', 'desired salary'],
    personaField: 'minimumAnnualSalaryUsd',
    format: (val) => (typeof val === 'number' ? `${val}` : null),
  },
];

export function mapFieldsFromPersona(rawFields: RawField[], profile: CandidateProfile): FormField[] {
  return rawFields.map((raw) => {
    if (raw.fieldType === FormFieldType.File) {
      return { ...raw, personaFieldMapped: null, answer: null };
    }

    const labelLower = raw.fieldLabel.toLowerCase();

    for (const rule of LABEL_RULES) {
      const lengthOk = rule.maxLabelLength === undefined || raw.fieldLabel.length <= rule.maxLabelLength;
      if (lengthOk && rule.keywords.some((kw) => labelLower.includes(kw))) {
        const rawVal = profile[rule.personaField];
        const answer = rule.format
          ? rule.format(rawVal)
          : typeof rawVal === 'string' && rawVal.length > 0
            ? rawVal
            : null;

        return { ...raw, personaFieldMapped: rule.personaField as string, answer };
      }
    }

    return { ...raw, personaFieldMapped: null, answer: null };
  });
}
