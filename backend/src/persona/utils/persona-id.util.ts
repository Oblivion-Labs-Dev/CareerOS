import { randomUUID } from 'crypto';

export function generateCandidateProfileId(): string {
  return `cpf_${randomUUID()}`;
}

export function generateWorkExperienceEntryId(): string {
  return `wex_${randomUUID()}`;
}

export function generateEducationEntryId(): string {
  return `edu_${randomUUID()}`;
}

export function generateSkillEntryId(): string {
  return `skl_${randomUUID()}`;
}

export function generateProjectEntryId(): string {
  return `prj_${randomUUID()}`;
}

export function generateCertificationEntryId(): string {
  return `crt_${randomUUID()}`;
}

export function generateResumeFileId(): string {
  return `rsf_${randomUUID()}`;
}
