import { CandidateProfile } from '../../persona/models/candidate-profile.model';
import { EducationEntry } from '../../persona/models/education-entry.model';
import { SkillEntry } from '../../persona/models/skill-entry.model';
import { WorkExperienceEntry } from '../../persona/models/work-experience-entry.model';

export interface ResolveAnswerInput {
  fieldLabel: string;
  fieldType: string;
  fieldId: string;
  required: boolean;
  companyName: string;
  profile: CandidateProfile;
  options?: string[];
  workExperiences?: WorkExperienceEntry[];
  educationEntries?: EducationEntry[];
  skills?: SkillEntry[];
}
