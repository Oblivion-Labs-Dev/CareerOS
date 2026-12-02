import { ProficiencyLevel } from '../enums/proficiency-level.enum';

export interface AddSkillEntryInput {
  skillName: string;
  skillCategory: string;
  proficiencyLevel: ProficiencyLevel;
  yearsOfExperience: number | null;
}
