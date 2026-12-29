import { ResumeFile } from '../../persona/models/resume-file.model';
import { selectBestProfileForJob } from '../../persona/utils/profile-matcher.util';

export interface ResumeMatchContext {
  jobTitle: string;
  departmentName?: string | null;
  descriptionText?: string | null;
  companyName?: string | null;
}

export interface ResumeSelectionResult {
  resume: ResumeFile | null;
  aiAzureScore: number;
  awsBackendScore: number;
  newGradScore: number;
  reason: string;
}

/**
 * Selects the best resume file from a profile's resume list.
 * Each of the 4 profiles now carries its own dedicated Resume.pdf, so when a
 * single resume is present it is returned directly. If multiple resumes are
 * present on the same profile, it delegates to `selectBestProfileForJob`.
 */
export function selectBestResumeForJob(
  resumeFiles: ResumeFile[],
  job?: ResumeMatchContext,
): ResumeSelectionResult {
  if (resumeFiles.length === 0) {
    return { resume: null, aiAzureScore: 0, awsBackendScore: 0, newGradScore: 0, reason: 'no-resumes' };
  }

  const fallback = resumeFiles.find((f) => f.isDefault) ?? resumeFiles[0]!;
  if (resumeFiles.length === 1 || !job) {
    return { resume: fallback, aiAzureScore: 0, awsBackendScore: 0, newGradScore: 0, reason: 'profile-default' };
  }

  const match = selectBestProfileForJob(job);
  const trackPattern =
    match.track === 'AI'
      ? /\bAI\b|AI Resume/i
      : match.track === 'NewGrad'
        ? /NewGrad/i
        : /\bSDE\b|SDE Resume/i;

  const matchedResume = resumeFiles.find((f) => trackPattern.test(`${f.label} ${f.filePath}`)) ?? fallback;
  return {
    resume: matchedResume,
    aiAzureScore: match.scores.ai,
    awsBackendScore: match.scores.sde,
    newGradScore: match.scores.newGrad,
    reason: match.reason,
  };
}
