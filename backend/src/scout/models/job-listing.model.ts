import { JobBoardSource, JobStatus } from '../enums/scout.enums';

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
  postedAtUtc: Date | null;
  updatedAtUtc: Date | null;
  compensationText: string | null;
  contentHash: string;
  firstSeenAtUtc: Date;
  lastSeenAtUtc: Date;
  jobStatus: JobStatus;
}
