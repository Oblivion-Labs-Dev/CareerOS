import { CompanySize } from '../enums/company-size.enum';
import { WorkExperienceType } from '../enums/work-experience-type.enum';
import {
  DemographicsInfo,
  SeniorityLevel,
  WorkAuthorizationInfo,
} from '../models/candidate-profile.model';

export interface UpdateCandidateProfileInput {
  firstName?: string;
  middleName?: string | null;
  lastName?: string;
  emailAddress?: string;
  phoneNumber?: string | null;
  locationCity?: string | null;
  locationStateOrRegion?: string | null;
  locationCountryCode?: string;
  postalCode?: string | null;
  linkedInProfileUrl?: string | null;
  githubProfileUrl?: string | null;
  personalWebsiteUrl?: string | null;
  professionalSummary?: string | null;
  yearsOfExperience?: number | null;
  earliestStartDate?: string | null;
  languages?: string[];
  targetJobTitles?: string[];
  targetSeniorityLevels?: SeniorityLevel[];
  targetLocations?: string[];
  minimumAnnualSalaryUsd?: number;
  isOpenToRemote?: boolean;
  preferredCompanySizes?: CompanySize[];
  targetWorkExperienceTypes?: WorkExperienceType[];
  excludedIndustries?: string[];
  excludedCompanies?: string[];
  maximumCommuteDistanceKm?: number;
  workAuthorization?: WorkAuthorizationInfo;
  demographics?: DemographicsInfo;
  onboardingCompleted?: boolean;
}
