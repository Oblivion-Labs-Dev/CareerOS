import { ProficiencyLevel } from '../enums/proficiency-level.enum';

export interface SkillEntry {
  skillEntryId: string;
  candidateProfileId: string;
  skillName: string;
  skillCategory: string;
  proficiencyLevel: ProficiencyLevel;
  yearsOfExperience: number | null;
  createdAtUtc: Date;
}
