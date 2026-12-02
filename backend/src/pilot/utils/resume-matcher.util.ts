import { ResumeFile } from '../../persona/models/resume-file.model';

export interface ResumeMatchContext {
  jobTitle: string;
  departmentName?: string | null;
  descriptionText?: string | null;
  companyName?: string | null;
}

export interface ResumeSelectionResult {
  resume: ResumeFile | null;
  score: number;
  reason: string;
}

const TOKEN_STOPWORDS = new Set([
  'with', 'that', 'this', 'from', 'have', 'will', 'your', 'team', 'work',
  'experience', 'years', 'using', 'software', 'engineer', 'engineering',
  'role', 'about', 'required', 'preferred', 'skills',
]);

function tokenize(text: string): Set<string> {
  const tokens = new Set<string>();
  for (const m of (text ?? '').toLowerCase().match(/[a-z0-9+#.-]{2,}/g) ?? []) {
    if (!TOKEN_STOPWORDS.has(m)) tokens.add(m);
  }
  return tokens;
}

/**
 * Dynamically selects the best uploaded ResumeFile for a job posting based on:
 *  - Tag/label alignment with jobTitle & departmentName (weighted 3x)
 *  - Token overlap between resume extractedText and job description (weighted 1x)
 *  - Default resume tie-breaker
 * Returns null if the user has no uploaded resumes.
 */
export function selectBestResumeForJob(
  resumeFiles: ResumeFile[],
  job?: ResumeMatchContext,
): ResumeSelectionResult {
  if (!resumeFiles || resumeFiles.length === 0) {
    return { resume: null, score: 0, reason: 'no-resumes-uploaded' };
  }

  const defaultResume = resumeFiles.find((f) => f.isDefault) ?? resumeFiles[0]!;
  if (resumeFiles.length === 1 || !job) {
    return { resume: defaultResume, score: 1, reason: 'single-or-default' };
  }

  const titleTokens = tokenize(`${job.jobTitle ?? ''} ${job.departmentName ?? ''}`);
  const descTokens = tokenize(job.descriptionText ?? '');

  let best: ResumeFile = defaultResume;
  let bestScore = -1;

  for (const resume of resumeFiles) {
    const labelAndTags = tokenize(`${resume.label ?? ''} ${(resume.tags ?? []).join(' ')}`);
    const bodyTokens = tokenize(resume.extractedText ?? '');

    let score = 0;
    for (const tok of titleTokens) {
      if (labelAndTags.has(tok)) score += 3;
      else if (bodyTokens.has(tok)) score += 1.5;
    }
    for (const tok of descTokens) {
      if (labelAndTags.has(tok)) score += 1.5;
      else if (bodyTokens.has(tok)) score += 0.5;
    }
    if (resume.isDefault) score += 0.25;

    if (score > bestScore) {
      bestScore = score;
      best = resume;
    }
  }

  return {
    resume: best,
    score: Math.round(bestScore * 10) / 10,
    reason: best.isDefault && bestScore <= 0.25 ? 'default-fallback' : 'content-matched',
  };
}
