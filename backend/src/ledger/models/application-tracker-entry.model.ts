import { AutoApplyProfileLabel } from '../../persona/models/candidate-profile.model';
import { ApplicationLifecycleStage } from '../enums/ledger.enums';

export type ApplicationOrigin = 'AUTOPILOT' | 'MANUAL';

export interface ApplicationTrackerEntry {
  applicationTrackerEntryId: string;
  candidateProfileId: string;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  pilotRunId: string | null;
  profileLabel?: AutoApplyProfileLabel | null;
  applyProfileId?: string | null;
  applicationOrigin?: ApplicationOrigin;
  sourcePlatform?: string | null;
  locationText?: string | null;
  notes?: string | null;
  currentLifecycleStage: ApplicationLifecycleStage;
  stageLastUpdatedAtUtc: Date;
  submitAttemptedAtUtc: Date | null;   // written before the submit click; non-null = click was issued
  applicationSubmittedAtUtc: Date | null;
  createdAtUtc: Date;
}
