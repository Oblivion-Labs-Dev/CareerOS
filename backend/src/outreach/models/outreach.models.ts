export type ProspectSource =
  | 'EXPLORIUM'
  | 'HN_HIRING'
  | 'GITHUB'
  | 'SCOUT_JOB'
  | 'CSV_IMPORT'
  | 'MANUAL';

export type ProspectStatus = 'NEW' | 'DRAFTED' | 'SKIPPED';

export type DraftStatus = 'DRAFTED_SAFE' | 'DRAFTED_LIVE' | 'FAILED';

export interface Prospect {
  prospectId: string;
  name: string;
  firstName: string;
  email: string;
  title: string;
  companyName: string;
  companyUrl: string | null;
  roleHiringFor: string;
  locationText: string;
  techStack: string[];
  contextSnippet: string;
  source: ProspectSource;
  sourceUrl: string | null;
  matchScore: number;
  status: ProspectStatus;
  discoveredAtUtc: string;
}

export interface OutreachDraft {
  draftId: string;
  prospectId: string;
  prospectName: string;
  prospectEmail: string;
  prospectTitle: string;
  companyName: string;
  roleHiringFor: string;
  sourceUrl: string | null;
  subject: string;
  body: string;
  llmProvider: string;
  deliveredTo: string;
  safeReviewMode: boolean;
  resumeAttached: boolean;
  status: DraftStatus;
  errorMessage: string | null;
  createdAtUtc: string;
}

export interface OutreachSettings {
  enabled: boolean;
  dailyLimit: number;
  dailyRunHour: number;
  safeReviewMode: boolean;
  sendDigestEmail: boolean;
  attachResume: boolean;
  lastRunDateLocal: string | null;
  lastRunAtUtc: string | null;
  updatedAtUtc: string;
}

export interface OutreachRunSummary {
  runAtUtc: string;
  discoveredCount: number;
  draftedCount: number;
  failedCount: number;
  safeReviewMode: boolean;
  digestSent: boolean;
  digestError: string | null;
  drafts: OutreachDraft[];
}

export interface DiscoverProspectsResult {
  discoveredCount: number;
  totalNewProspects: number;
  sourcesChecked: string[];
  prospects: Prospect[];
}

export interface OutreachStatus {
  gmailConfigured: boolean;
  gmailUser: string | null;
  exploriumConfigured: boolean;
  anthropicApiConfigured: boolean;
  claudeCliAvailable: boolean;
  running: boolean;
  totalProspects: number;
  newProspects: number;
  totalDrafts: number;
  draftsToday: number;
  settings: OutreachSettings;
}
