import { AutoApplyProfileLabel } from '../../persona/models/candidate-profile.model';
import { AutoApplyRole } from '../enums/vigil.enums';

export interface EnqueueJobInput {
  candidateProfileId: string;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  role?: AutoApplyRole | null;
  profileLabel?: AutoApplyProfileLabel | null;
  applyProfileId?: string | null;
  fitScore?: number | null;
}
