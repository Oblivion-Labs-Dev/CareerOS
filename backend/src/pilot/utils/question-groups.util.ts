import { labelsMatch } from '../../recall/utils/label-normalize.util';

export interface QuestionJobContext {
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
}

// One distinct screening question and every application waiting on it.
export interface QuestionGroup {
  question: string; // representative wording (the longest variant seen)
  fieldType: string;
  jobCount: number; // how many review jobs ask this question
  unblocksAlone: number; // jobs for which this is the ONLY remaining question
  jobListingIds: string[];
  soloJobListingIds: string[]; // the honest "answering this finishes these" set
  options?: string[];
  companies?: string[];
  jobs?: QuestionJobContext[];
}

export interface JobPendingQuestions {
  jobListingId: string;
  companyName?: string;
  jobTitle?: string;
  applyUrl?: string;
  labels: { label: string; fieldType: string; options?: string[] }[];
}

// Two labels are the same question if, normalized, one contains the other —
// the same (asymmetric) rule `labelsMatch` applies at fill time, so a group's
// "unblocks N" count is a promise the resolver can actually keep.
function sameQuestion(a: string, b: string): boolean {
  return labelsMatch(a, b) || labelsMatch(b, a);
}

interface MutableGroup {
  rep: string;
  fieldType: string;
  jobs: Set<string>;
  options: Set<string>;
  companies: Set<string>;
  jobContexts: Map<string, QuestionJobContext>;
}

// Group the outstanding questions across all stalled jobs so one answer can clear
// many. Mirrors CareerOS's pending_question_groups: group with the resolver's matcher,
// surface a job count and the honest solo (finishes-alone) count.
export function groupPendingQuestions(jobs: JobPendingQuestions[]): QuestionGroup[] {
  const groups: MutableGroup[] = [];
  const blockersPerJob = new Map<string, number>();

  for (const job of jobs) {
    // De-dupe labels within a single job first so it isn't counted twice.
    const seen: MutableGroup[] = [];
    for (const { label, fieldType, options } of job.labels) {
      let match = groups.find((g) => sameQuestion(g.rep, label));
      if (!match) {
        match = {
          rep: label,
          fieldType,
          jobs: new Set(),
          options: new Set(),
          companies: new Set(),
          jobContexts: new Map(),
        };
        groups.push(match);
      }
      // Keep the longest wording as the representative (most answerable).
      if (label.length > match.rep.length) match.rep = label;
      match.jobs.add(job.jobListingId);
      if (job.companyName) match.companies.add(job.companyName);
      if (job.companyName && job.jobTitle && job.applyUrl && !match.jobContexts.has(job.jobListingId)) {
        match.jobContexts.set(job.jobListingId, {
          jobListingId: job.jobListingId,
          companyName: job.companyName,
          jobTitle: job.jobTitle,
          applyUrl: job.applyUrl,
        });
      }
      for (const opt of options ?? []) {
        const clean = opt.trim();
        if (clean) match.options.add(clean);
      }
      if (!seen.includes(match)) seen.push(match);
    }
    blockersPerJob.set(job.jobListingId, seen.length);
  }

  return groups
    .map((g) => {
      const jobIds = [...g.jobs];
      const solo = jobIds.filter((id) => blockersPerJob.get(id) === 1);
      return {
        question: g.rep,
        fieldType: g.fieldType,
        jobCount: jobIds.length,
        unblocksAlone: solo.length,
        jobListingIds: jobIds,
        soloJobListingIds: solo,
        ...(g.options.size > 0 ? { options: [...g.options].slice(0, 25) } : {}),
        ...(g.companies.size > 0 ? { companies: [...g.companies] } : {}),
        ...(g.jobContexts.size > 0 ? { jobs: [...g.jobContexts.values()] } : {}),
      };
    })
    .sort((a, b) => b.unblocksAlone - a.unblocksAlone || b.jobCount - a.jobCount);
}
