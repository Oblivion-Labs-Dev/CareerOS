export interface NormalizedJobListing {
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
}
