import { CandidateProfile } from '../../persona/models/candidate-profile.model';

export interface ResolveAnswerInput {
  fieldLabel: string;
  fieldType: string;   // matches FormFieldType values: 'TEXT' | 'SELECT' | 'COMBOBOX' etc.
  fieldId: string;
  required: boolean;
  companyName: string;
  profile: CandidateProfile;
}
