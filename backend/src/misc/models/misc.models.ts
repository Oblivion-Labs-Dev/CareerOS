import type { AgentProviderStatus } from '../../oracle/services/oracle.service';

export type ReferralStatus = 'DRAFTED' | 'REQUESTED' | 'REFERRED' | 'INTERVIEW' | 'CLOSED';
export type TargetCompanyTier = 'TIER_1' | 'TIER_2' | 'TIER_3';
export type MarketRegionType = 'DOMESTIC' | 'INTERNATIONAL' | 'REMOTE';
export type PrepStatus = 'TODO' | 'IN_PROGRESS' | 'READY';

export interface Accomplishment {
  accomplishmentId: string;
  candidateProfileId: string;
  title: string;
  category: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  metrics: string[];
  skills: string[];
  companyName: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface CoverLetterRecord {
  coverLetterId: string;
  candidateProfileId: string;
  companyName: string;
  jobTitle: string;
  jobDescription: string;
  content: string;
  provider: string;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface ReferralRecord {
  referralId: string;
  candidateProfileId: string;
  contactName: string;
  contactEmail: string | null;
  contactRole: string | null;
  companyName: string;
  targetRole: string;
  status: ReferralStatus;
  notes: string | null;
  linkedUrl: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface TargetCompanyRecord {
  targetCompanyId: string;
  candidateProfileId: string;
  companyName: string;
  tier: TargetCompanyTier;
  maxApplications: number;
  careersUrl: string | null;
  notes: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface MarketTargetRecord {
  marketTargetId: string;
  candidateProfileId: string;
  name: string;
  regionType: MarketRegionType;
  locations: string[];
  maxPostingAgeDays: number;
  visaNotes: string | null;
  notes: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface InterviewPrepItem {
  prepItemId: string;
  candidateProfileId: string;
  category: string;
  topic: string;
  companyName: string | null;
  status: PrepStatus;
  notes: string | null;
  linkedAccomplishmentIds: string[];
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface TailoredStoryRecommendation {
  accomplishmentId: string;
  title: string;
  category: string;
  relevanceScore: number;
  matchedTerms: string[];
  bullet: string;
  metrics: string[];
}

export interface ResumeTailorResult {
  atsScore: number;
  matchedTerms: string[];
  missingTerms: string[];
  totalRequiredTerms: number;
  resumeUsedLabel: string | null;
  recommendedStories: TailoredStoryRecommendation[];
}

export interface SystemDiagnosticsSnapshot {
  dbPath: string;
  dbSizeBytes: number;
  journalMode: string;
  tableCounts: Record<string, number>;
  activeLeases: Array<{
    claimKey: string;
    candidateProfileId: string;
    jobListingId: string;
    ownerRunId: string;
    leasedAt: string;
    expiresAt: string;
  }>;
  deferredJobs: Array<{
    deferredJobId: string;
    companyName: string;
    jobTitle: string;
    reason: string;
    fitScore: number | null;
    deferredAt: string;
  }>;
  vigilQueueSummary: {
    pending: number;
    applying: number;
    applied: number;
    failed: number;
    skipped: number;
    recentItems: Array<{
      vigilQueueItemId: string;
      companyName: string;
      jobTitle: string;
      status: string;
      fitScore: number | null;
      skipReason: string | null;
      enqueuedAt: string;
    }>;
  };
  recentPilotRuns: Array<{
    pilotRunId: string;
    companyName: string;
    jobTitle: string;
    mode: string;
    status: string;
    fieldsFilled: number;
    startedAt: string;
    durationMs: number | null;
    errorMessage: string | null;
  }>;
  agentProviders?: AgentProviderStatus;
  generatedAtUtc: string;
}
