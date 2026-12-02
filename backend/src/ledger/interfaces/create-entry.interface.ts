import { ApplicationLifecycleStage } from '../enums/ledger.enums';
import { ApplicationOrigin } from '../models/application-tracker-entry.model';

export interface CreateEntryInput {
  candidateProfileId: string;
  jobListingId?: string;
  companyName: string;
  jobTitle: string;
  applyUrl?: string;
  pilotRunId?: string | null;
  applicationOrigin?: ApplicationOrigin;
  sourcePlatform?: string | null;
  locationText?: string | null;
  notes?: string | null;
  initialStage?: ApplicationLifecycleStage;
  appliedAtUtc?: string | Date | null;
}
