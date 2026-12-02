export interface CandidateProfileCreatedEvent {
  candidateProfileId: string;
  emailAddress: string;
  occurredAtUtc: Date;
}

export interface ResumeUploadedEvent {
  candidateProfileId: string;
  resumeDocumentId: string;
  originalFileNameWithExtension: string;
  occurredAtUtc: Date;
}

export interface ResumeParsingCompletedEvent {
  candidateProfileId: string;
  resumeDocumentId: string;
  extractedSkillCount: number;
  occurredAtUtc: Date;
}

export interface JobListingDiscoveredEvent {
  jobListingId: string;
  jobTitle: string;
  companyName: string;
  jobBoardSource: string;
  occurredAtUtc: Date;
}

export interface JobListingUpdatedEvent {
  jobListingId: string;
  jobTitle: string;
  companyName: string;
  previousContentHash: string;
  newContentHash: string;
  occurredAtUtc: Date;
}

export interface JobListingClosedEvent {
  jobListingId: string;
  jobTitle: string;
  companyName: string;
  occurredAtUtc: Date;
}

export const SCOUT_EVENTS = {
  JOB_DISCOVERED: 'scout.job.discovered',
  JOB_UPDATED: 'scout.job.updated',
  JOB_CLOSED: 'scout.job.closed',
} as const;

export interface JobMatchScoredEvent {
  candidateProfileId: string;
  jobListingId: string;
  jobMatchScoreId: string;
  overallMatchPercentage: number;
  meetsMinimumQueueingThreshold: boolean;
  occurredAtUtc: Date;
}

export interface ApplicationDraftReadyEvent {
  candidateProfileId: string;
  jobListingId: string;
  applicationDraftId: string;
  occurredAtUtc: Date;
}

export interface ApplicationSubmittedEvent {
  candidateProfileId: string;
  jobListingId: string;
  applicationDraftId: string;
  applicationTrackerEntryId: string;
  occurredAtUtc: Date;
}

export interface ApplicationStatusChangedEvent {
  candidateProfileId: string;
  applicationTrackerEntryId: string;
  previousLifecycleStage: string;
  newLifecycleStage: string;
  occurredAtUtc: Date;
}
