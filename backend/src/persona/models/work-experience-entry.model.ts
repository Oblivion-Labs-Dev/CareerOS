import { WorkExperienceType } from '../enums/work-experience-type.enum';

export interface WorkExperienceEntry {
  workExperienceEntryId: string;
  candidateProfileId: string;
  companyName: string;
  jobTitle: string;
  workExperienceType: WorkExperienceType;
  startDateMonthYear: string;
  endDateMonthYear: string | null;
  isCurrent: boolean;
  locationCity: string | null;
  locationCountryCode: string | null;
  isRemote: boolean;
  responsibilitiesAndAchievements: string[];
  createdAtUtc: Date;
}
