import { JobBoardSource, JobStatus } from '../enums/scout.enums';

export type FreshnessState = 'ACTIVE' | 'POSSIBLY_CLOSED' | 'CLOSED';

export interface JobListing {
  jobListingId: string;
  sourceSystem: JobBoardSource;
  sourceJobId: string;
  boardSlug: string;
  companyName: string;
  jobTitle: string;
  locationText: string;
  departmentName: string | null;
  descriptionText: string;
  applyUrl: string;
  canonicalUrl?: string;
  fingerprint?: string;
  fuzzySignature?: string;
  crossSourceKey?: string;
  postedAtUtc: Date | null;
  updatedAtUtc: Date | null;
  compensationText: string | null;
  contentHash: string;
  firstSeenAtUtc: Date;
  lastSeenAtUtc: Date;
  jobStatus: JobStatus;
  freshnessState?: FreshnessState;
  missingSyncCount?: number;
  mergedSources?: string[];
}
