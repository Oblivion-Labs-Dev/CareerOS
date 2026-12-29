import { AutoApplyProfileLabel } from '../../persona/models/candidate-profile.model';
import { AutoApplyRole, VigilQueueItemStatus } from '../enums/vigil.enums';

export interface VigilQueueItem {
  vigilQueueItemId: string;
  candidateProfileId: string;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  role: AutoApplyRole | null;
  profileLabel?: AutoApplyProfileLabel | null;
  applyProfileId?: string | null;
  fitScore: number | null;         // 0–100 relevancy score from Compass/Scout
  status: VigilQueueItemStatus;
  ledgerEntryId: string | null;    // set once the live-run creates a Ledger entry
  pilotRunId: string | null;       // set once the live-run completes
  skipReason: string | null;
  enqueuedAtUtc: Date;
  appliedAtUtc: Date | null;
}
