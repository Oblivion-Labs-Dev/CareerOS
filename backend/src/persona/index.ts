export { PersonaModule } from './persona.module';

export type { CandidateProfile, ProfileTrack, AutoApplyProfileLabel } from './models/candidate-profile.model';
export { selectBestProfileForJob } from './utils/profile-matcher.util';
export type { ProfileMatchContext, ProfileSelectionResult } from './utils/profile-matcher.util';
export type { WorkExperienceEntry } from './models/work-experience-entry.model';
export type { EducationEntry } from './models/education-entry.model';
export type { SkillEntry } from './models/skill-entry.model';
export type { ProjectEntry } from './models/project-entry.model';
export type { CertificationEntry } from './models/certification-entry.model';
export type { ResumeFile } from './models/resume-file.model';

export { CompanySize } from './enums/company-size.enum';
export { ProficiencyLevel } from './enums/proficiency-level.enum';
export { WorkExperienceType } from './enums/work-experience-type.enum';
