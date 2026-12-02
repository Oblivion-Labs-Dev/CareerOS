import { RoleFamily } from '../utils/role-shape-scorer.util';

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
  roleFamily?: RoleFamily;
  roleAffinityScore?: number;
  skillCoverageScore?: number;
  matchedSkills?: string[];
  missingSkills?: string[];
  scoredAtUtc: Date;
}

export interface CompassMatchesResult {
  candidateProfileId: string;
  totalJobsScanned: number;
  totalPassed: number;
  matches: CompassMatch[];
}
