import { CompanySize } from '../enums/company-size.enum';
import { WorkExperienceType } from '../enums/work-experience-type.enum';

export type ProfileTrack = 'SDE' | 'AI' | 'NewGrad' | 'NDE';
export type AutoApplyProfileLabel = 'SDE' | 'AI' | 'NewGrad' | 'General';

export interface CandidateProfile {
  candidateProfileId: string;
  profileLabel?: string;
  profileTrack?: ProfileTrack;
  autoApplyEnabled?: boolean;
  isPrimary?: boolean;
  yearsOfExperience?: number;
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
  createdAtUtc: Date;
  lastUpdatedAtUtc: Date;
}
