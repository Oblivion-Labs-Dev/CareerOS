import { AutoApplyProfileLabel } from '../../persona/models/candidate-profile.model';

export interface StartLiveRunInput {
  candidateProfileId: string;
  jobListingId: string;
  applyProfileId?: string | null;
  profileLabel?: AutoApplyProfileLabel | null;
}
