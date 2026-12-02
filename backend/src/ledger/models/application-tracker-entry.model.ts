import { ApplicationLifecycleStage } from '../enums/ledger.enums';

export type ApplicationOrigin = 'AUTOPILOT' | 'MANUAL';

export interface BlockingContradictionRecord {
  domain: string;
  rule: string;
  fieldId?: string;
  question?: string;
  reason: string;
  recordedAt: string;
}

export interface ApplicationTrackerEntry {
  applicationTrackerEntryId: string;
  candidateProfileId: string;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  pilotRunId: string | null;
  applicationOrigin?: ApplicationOrigin;
  sourcePlatform?: string | null;
  locationText?: string | null;
  notes?: string | null;
  currentLifecycleStage: ApplicationLifecycleStage;
  stageLastUpdatedAtUtc: Date;
  submitAttemptedAtUtc: Date | null;   // written before the submit click; non-null = click was issued
  applicationSubmittedAtUtc: Date | null;
  confirmedAtUtc?: Date | null;
  confirmationSource?: string | null;
  blockingContradictions?: BlockingContradictionRecord[];
  createdAtUtc: Date;
}
