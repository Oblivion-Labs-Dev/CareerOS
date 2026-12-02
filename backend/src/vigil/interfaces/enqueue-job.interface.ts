import { AutoApplyRole } from '../enums/vigil.enums';

export interface EnqueueJobInput {
  candidateProfileId: string;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  role?: AutoApplyRole | null;
  fitScore?: number | null;
}
