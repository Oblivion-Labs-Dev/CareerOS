export const DeferredReason = {
  CompanyCap:  'COMPANY_CAP',
  InFlightCap: 'IN_FLIGHT_CAP',
  Blocklisted: 'BLOCKLISTED',
  SeniorRole:  'SENIOR_ROLE',
} as const;
export type DeferredReason = (typeof DeferredReason)[keyof typeof DeferredReason];

export interface DeferredJob {
  deferredJobId: string;
  candidateProfileId: string;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  fitScore: number | null;
  reason: DeferredReason;
  capDetail: string | null;        // e.g. "3/3 per day"
  nextEligibleAtUtc: Date | null;  // null = no automatic reset (blocklist/senior)
  deferredAtUtc: Date;
}
