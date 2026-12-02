import { CandidateProfile } from '../../persona/models/candidate-profile.model';
import { checkSeniority } from '../../compass/utils/seniority-filter.util';

export function isBlocklistedCompany(companyName: string, profile?: CandidateProfile | null): boolean {
  const excluded = profile?.excludedCompanies ?? [];
  if (excluded.length === 0) return false;
  const lower = companyName.toLowerCase().trim();
  return excluded.some((blocked) => {
    const b = blocked.toLowerCase().trim();
    return b.length > 0 && (lower === b || lower.startsWith(`${b} `) || lower.includes(` ${b}`));
  });
}

export function isSeniorRole(jobTitle: string, profile?: CandidateProfile | null): boolean {
  return !checkSeniority(jobTitle, profile ?? undefined).passes;
}
