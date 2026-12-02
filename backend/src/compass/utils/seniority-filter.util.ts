import { CandidateProfile, SeniorityLevel } from '../../persona/models/candidate-profile.model';
import { WorkExperienceType } from '../../persona/enums/work-experience-type.enum';
import { detectTitleSeniorityLevel } from './role-shape-scorer.util';

export interface SeniorityCheckResult {
  passes: boolean;
  reason: string | null;
}

const DEFAULT_ALLOWED_LEVELS: SeniorityLevel[] = ['entry', 'mid', 'senior'];

export function resolveAllowedSeniorityLevels(profile?: CandidateProfile): Set<SeniorityLevel> {
  if (profile?.targetSeniorityLevels && profile.targetSeniorityLevels.length > 0) {
    return new Set(profile.targetSeniorityLevels);
  }

  const levels = new Set<SeniorityLevel>(['entry', 'mid']);
  const titles = (profile?.targetJobTitles ?? []).join(' ').toLowerCase();
  if (/\b(senior|sr\.?)\b/.test(titles)) levels.add('senior');
  if (/\b(staff|principal)\b/.test(titles)) levels.add('staff');
  if (/\blead\b/.test(titles)) levels.add('lead');
  if (/\b(manager|director|head)\b/.test(titles)) levels.add('manager');
  if (
    profile?.targetWorkExperienceTypes?.includes(WorkExperienceType.Internship) ||
    /\bintern\b/.test(titles)
  ) {
    levels.add('intern');
  }
  if (!profile) {
    return new Set(DEFAULT_ALLOWED_LEVELS);
  }
  return levels;
}

export function checkSeniority(jobTitle: string, profile?: CandidateProfile): SeniorityCheckResult {
  const detected = detectTitleSeniorityLevel(jobTitle);
  const allowed = resolveAllowedSeniorityLevels(profile);

  if (!allowed.has(detected)) {
    return {
      passes: false,
      reason: `seniority "${detected}" not in target levels (${Array.from(allowed).join(', ')}) — "${jobTitle}"`,
    };
  }

  return { passes: true, reason: null };
}

export function scoreSeniority(
  jobTitle: string,
  targetTitles: string[],
  profile?: CandidateProfile,
): number {
  const detected = detectTitleSeniorityLevel(jobTitle);
  const allowed = resolveAllowedSeniorityLevels(profile);
  const targetLow = targetTitles.join(' ').toLowerCase();

  if (allowed.has(detected)) {
    if (detected === 'senior' && /\b(senior|sr\.?)\b/.test(targetLow)) return 15;
    if (detected === 'staff' && /\b(staff|principal)\b/.test(targetLow)) return 15;
    if (detected === 'mid') return 15;
    if (detected === 'entry') return 12;
    return 14;
  }
  return 0;
}
