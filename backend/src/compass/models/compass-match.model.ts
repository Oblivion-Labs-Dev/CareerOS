import { AutoApplyProfileLabel } from '../../persona/models/candidate-profile.model';

export interface CompassMatch {
  jobListingId: string;
  candidateProfileId: string;
  companyName: string;
  jobTitle: string;
  locationText: string;
  departmentName: string | null;
  applyUrl: string;
  matchScore: number;
  titleScore: number;
  locationScore: number;
  seniorityScore: number;
  recommendedProfileLabel?: AutoApplyProfileLabel;
  recommendedProfileId?: string;
  recommendedProfileReason?: string;
  scoredAtUtc: Date;
}

export interface CompassMatchesResult {
  candidateProfileId: string;
  totalJobsScanned: number;
  totalPassed: number;
  matches: CompassMatch[];
}
