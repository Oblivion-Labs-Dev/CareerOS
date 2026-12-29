import { AutoApplyProfileLabel } from '../../persona/models/candidate-profile.model';
import { PilotMode, PilotRunStatus } from '../enums/pilot.enums';
import { FormField } from './form-field.model';

export interface PilotRun {
  pilotRunId: string;
  candidateProfileId: string;
  applyProfileId?: string | null;
  profileLabel?: AutoApplyProfileLabel | null;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  mode: PilotMode;
  status: PilotRunStatus;
  fieldsDetected: FormField[];
  fieldsFilled: number;
  fieldsUnanswered: FormField[];
  ledgerEntryId: string | null;
  screenshotPath: string | null;
  startedAtUtc: Date;
  completedAtUtc: Date | null;
  durationMs: number | null;
  errorMessage: string | null;
}
