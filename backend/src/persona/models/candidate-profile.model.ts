import { CompanySize } from '../enums/company-size.enum';
import { WorkExperienceType } from '../enums/work-experience-type.enum';

export type SeniorityLevel =
  | 'intern'
  | 'entry'
  | 'mid'
  | 'senior'
  | 'staff'
  | 'lead'
  | 'manager';

export interface WorkAuthorizationInfo {
  authorizedToWorkInUS: boolean | null;
  requiresVisaSponsorship: boolean | null;
  citizenshipStatus?: string | null;
}

export interface DemographicsInfo {
  gender?: string | null;
  pronouns?: string | null;
  raceEthnicity?: string | null;
  hispanicLatino?: boolean | null;
  veteranStatus?: string | null;
  disabilityStatus?: string | null;
}

export interface CandidateProfile {
  candidateProfileId: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  emailAddress: string;
  phoneNumber: string | null;
  locationCity: string | null;
  locationStateOrRegion: string | null;
  locationCountryCode: string;
  postalCode?: string | null;
  linkedInProfileUrl: string | null;
  githubProfileUrl: string | null;
  personalWebsiteUrl: string | null;
  professionalSummary: string | null;
  yearsOfExperience?: number | null;
  earliestStartDate?: string | null;
  languages?: string[];
  targetJobTitles: string[];
  targetSeniorityLevels?: SeniorityLevel[];
  targetLocations: string[];
  minimumAnnualSalaryUsd: number;
  isOpenToRemote: boolean;
  preferredCompanySizes: CompanySize[];
  targetWorkExperienceTypes: WorkExperienceType[];
  excludedIndustries: string[];
  excludedCompanies?: string[];
  maximumCommuteDistanceKm: number;
  workAuthorization?: WorkAuthorizationInfo;
  demographics?: DemographicsInfo;
  onboardingCompleted?: boolean;
  createdAtUtc: Date;
  lastUpdatedAtUtc: Date;
}
