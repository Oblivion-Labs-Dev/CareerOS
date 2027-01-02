import { CompanySize } from '../enums/company-size.enum';
import { WorkExperienceType } from '../enums/work-experience-type.enum';

export interface CreateCandidateProfileInput {
  firstName: string;
  middleName: string | null;
  lastName: string;
  emailAddress: string;
  phoneNumber: string | null;
  locationCity: string | null;
  locationStateOrRegion: string | null;
  locationCountryCode: string;
  linkedInProfileUrl: string | null;
  githubProfileUrl: string | null;
  personalWebsiteUrl: string | null;
  professionalSummary: string | null;
  targetJobTitles: string[];
  targetLocations: string[];
  minimumAnnualSalaryUsd: number;
  isOpenToRemote: boolean;
  preferredCompanySizes: CompanySize[];
  targetWorkExperienceTypes: WorkExperienceType[];
  excludedIndustries: string[];
  maximumCommuteDistanceKm: number;
}
