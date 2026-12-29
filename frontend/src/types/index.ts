// ── Enums (as const objects — required by erasableSyntaxOnly) ─────────────────

export const ApplicationLifecycleStage = {
  Queued: 'QUEUED',
  Applying: 'APPLYING',
  DraftReady: 'DRAFT_READY',
  ActionRequired: 'ACTION_REQUIRED',
  Submitted: 'SUBMITTED',
  SubmissionUnknown: 'SUBMISSION_UNKNOWN',
  NeedsReview: 'NEEDS_REVIEW',
  Ineligible: 'INELIGIBLE',
  AcknowledgedByEmployer: 'ACKNOWLEDGED_BY_EMPLOYER',
  InterviewScheduled: 'INTERVIEW_SCHEDULED',
  Rejected: 'REJECTED',
  OfferReceived: 'OFFER_RECEIVED',
  Withdrawn: 'WITHDRAWN',
} as const;
export type ApplicationLifecycleStage = (typeof ApplicationLifecycleStage)[keyof typeof ApplicationLifecycleStage];

export const VigilQueueItemStatus = {
  Pending: 'PENDING',
  Applying: 'APPLYING',
  Applied: 'APPLIED',
  Failed: 'FAILED',
  Skipped: 'SKIPPED',
} as const;
export type VigilQueueItemStatus = (typeof VigilQueueItemStatus)[keyof typeof VigilQueueItemStatus];

export const AutoApplyRole = {
  SoftwareEngineer: 'SOFTWARE_ENGINEER',
  ProductManager: 'PRODUCT_MANAGER',
  Designer: 'DESIGNER',
  DataScientist: 'DATA_SCIENTIST',
  DevOps: 'DEVOPS',
  DataEngineer: 'DATA_ENGINEER',
  MachineLearning: 'MACHINE_LEARNING',
  Other: 'OTHER',
} as const;
export type AutoApplyRole = (typeof AutoApplyRole)[keyof typeof AutoApplyRole];

export const AutopilotState = {
  Idle: 'IDLE',
  Running: 'RUNNING',
  Paused: 'PAUSED',
  Stopping: 'STOPPING',
  Stopped: 'STOPPED',
} as const;
export type AutopilotState = (typeof AutopilotState)[keyof typeof AutopilotState];

export const JobStatus = {
  Active: 'ACTIVE',
  Closed: 'CLOSED',
  Unknown: 'UNKNOWN',
} as const;
export type JobStatus = (typeof JobStatus)[keyof typeof JobStatus];

export const RecallAnswerScope = {
  Global: 'STANDING',
  Standing: 'STANDING',
  Company: 'COMPANY',
} as const;
export type RecallAnswerScope = (typeof RecallAnswerScope)[keyof typeof RecallAnswerScope];

export const CompanySize = {
  Startup: 'STARTUP',
  Midsize: 'MIDSIZE',
  Enterprise: 'ENTERPRISE',
} as const;
export type CompanySize = (typeof CompanySize)[keyof typeof CompanySize];

export const WorkExperienceType = {
  FullTime: 'FULL_TIME',
  PartTime: 'PART_TIME',
  Contract: 'CONTRACT',
  Internship: 'INTERNSHIP',
  Freelance: 'FREELANCE',
} as const;
export type WorkExperienceType = (typeof WorkExperienceType)[keyof typeof WorkExperienceType];

// ── Persona ──────────────────────────────────────────────────────────────────

export type ProfileTrack = 'SDE' | 'AI' | 'NewGrad' | 'NDE';
export type AutoApplyProfileLabel = 'SDE' | 'AI' | 'NewGrad' | 'General';

export interface CandidateProfile {
  candidateProfileId: string;
  profileLabel?: string;
  profileTrack?: ProfileTrack;
  autoApplyEnabled?: boolean;
  isPrimary?: boolean;
  yearsOfExperience?: number;
  firstName: string;
  middleName: string | null;
  lastName: string;
  emailAddress: string;
  phoneNumber: string | null;
  locationCity: string | null;
  locationStateOrRegion: string | null;
  locationCountryCode: string;
  linkedInProfileUrl: string | null;
  githubProfileUrl: string | null;
  personalWebsiteUrl: string | null;
  professionalSummary: string | null;
  targetJobTitles: string[];
  targetLocations: string[];
  minimumAnnualSalaryUsd: number;
  isOpenToRemote: boolean;
  preferredCompanySizes: CompanySize[];
  targetWorkExperienceTypes: WorkExperienceType[];
  excludedIndustries: string[];
  maximumCommuteDistanceKm: number;
  createdAtUtc: string;
  lastUpdatedAtUtc: string;
}

export interface WorkExperience {
  workExperienceEntryId: string;
  candidateProfileId: string;
  companyName: string;
  jobTitle: string;
  workExperienceType: string;
  startDateMonthYear: string;
  endDateMonthYear: string | null;
  isCurrent: boolean;
  locationCity: string | null;
  locationCountryCode: string | null;
  isRemote: boolean;
  responsibilitiesAndAchievements: string[];
  createdAtUtc: string;
}

export interface Education {
  educationEntryId: string;
  candidateProfileId: string;
  institutionName: string;
  degreeTitle: string;
  fieldOfStudy: string;
  startYear: number | null;
  graduationYear: number | null;
  gpaScore: number | null;
  relevantCoursework: string[];
  createdAtUtc: string;
}

export interface Skill {
  skillEntryId: string;
  candidateProfileId: string;
  skillName: string;
  skillCategory: string;
  proficiencyLevel: string;
  yearsOfExperience: number | null;
  createdAtUtc: string;
}

export interface Project {
  projectEntryId: string;
  candidateProfileId: string;
  projectName: string;
  projectDescription: string;
  technologiesUsed: string[];
  projectUrl: string | null;
  repositoryUrl: string | null;
  startDateMonthYear: string;
  endDateMonthYear: string | null;
  isCurrent: boolean;
  createdAtUtc: string;
}

export interface Certification {
  certificationEntryId: string;
  candidateProfileId: string;
  certificationName: string;
  issuingOrganization: string;
  issuedDateMonthYear: string | null;
  expirationDateMonthYear: string | null;
  credentialId: string | null;
  credentialUrl: string | null;
  createdAtUtc: string;
}

// ── Scout ─────────────────────────────────────────────────────────────────────

export interface JobListing {
  jobListingId: string;
  sourceSystem: string;
  sourceJobId: string;
  boardSlug: string;
  companyName: string;
  jobTitle: string;
  locationText: string;
  departmentName: string | null;
  descriptionText: string;
  applyUrl: string;
  postedAtUtc: string | null;
  updatedAtUtc: string | null;
  compensationText: string | null;
  contentHash: string;
  firstSeenAtUtc: string;
  lastSeenAtUtc: string;
  jobStatus: JobStatus;
}

export interface JobBoard {
  boardId: string;
  boardSlug: string;
  companyName: string;
  boardUrl: string;
  sourceSystem: string;
  lastRefreshedAtUtc: string | null;
  totalJobsSeen: number;
  createdAtUtc: string;
}

// ── Compass ───────────────────────────────────────────────────────────────────

export interface CompassMatch {
  jobListingId: string;
  candidateProfileId: string;
  companyName: string;
  jobTitle: string;
  locationText: string;
  departmentName: string | null;
  applyUrl: string;
  matchScore: number;
  titleScore: number;
  locationScore: number;
  seniorityScore: number;
  recommendedProfileLabel?: AutoApplyProfileLabel;
  recommendedProfileId?: string;
  recommendedProfileReason?: string;
  scoredAtUtc: string;
}

export interface CompassMatchesResult {
  candidateProfileId: string;
  totalJobsScanned: number;
  totalPassed: number;
  matches: CompassMatch[];
}

// ── Ledger ────────────────────────────────────────────────────────────────────

export type ApplicationOrigin = 'AUTOPILOT' | 'MANUAL';

export interface ApplicationTrackerEntry {
  applicationTrackerEntryId: string;
  candidateProfileId: string;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  currentLifecycleStage: ApplicationLifecycleStage;
  pilotRunId: string | null;
  profileLabel?: AutoApplyProfileLabel | null;
  applyProfileId?: string | null;
  applicationOrigin?: ApplicationOrigin;
  sourcePlatform?: string | null;
  locationText?: string | null;
  notes?: string | null;
  submitAttemptedAtUtc: string | null;
  applicationSubmittedAtUtc: string | null;
  stageLastUpdatedAtUtc: string;
  createdAtUtc: string;
}

// ── Vigil ─────────────────────────────────────────────────────────────────────

export interface VigilSettings {
  enabled: boolean;
  maxPerNight: number;
  minFitScore: number;
  enabledRoles: AutoApplyRole[];
  nightStartHour: number;
  nightEndHour: number;
  updatedAtUtc: string;
}

export interface VigilQueueItem {
  vigilQueueItemId: string;
  candidateProfileId: string;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  role: AutoApplyRole | null;
  profileLabel?: AutoApplyProfileLabel | null;
  applyProfileId?: string | null;
  fitScore: number | null;
  status: VigilQueueItemStatus;
  ledgerEntryId: string | null;
  pilotRunId: string | null;
  skipReason: string | null;
  enqueuedAtUtc: string;
  appliedAtUtc: string | null;
}

// ── Pilot ─────────────────────────────────────────────────────────────────────

export type DailyCampaignPhase =
  | 'SCOUTING'
  | 'APPLYING'
  | 'SYNCING'
  | 'DONE_FOR_TODAY'
  | 'WAITING'
  | 'OFFER_RECEIVED'
  | 'DISABLED';

export interface DailyCampaignStatus {
  enabled: boolean;
  dayNumber: number;
  targetDays: number;
  daysRemaining: number;
  daysCompleted: number;
  phase: DailyCampaignPhase;
  doneForToday: boolean;
  todayScoutedNewJobs: number;
  todayApplied: number;
  dailyGoal: number;
  dailyRunHour: number;
  nextRunLabel: string;
  campaignStartDate: string;
  lastCompletedLocalDate: string | null;
  lastScoutedAtUtc: string | null;
}

export interface AutopilotStatus {
  state: AutopilotState;
  runsSinceStart: number;
  successCount: number;
  failCount: number;
  skippedCount: number;
  currentJobId: string | null;
  currentItemId: string | null;
  startedAtUtc: string | null;
  lastActivityAtUtc: string | null;
  dailyCampaign?: DailyCampaignStatus;
}

export interface FormField {
  fieldLabel: string;
  fieldId: string;
  tagName: string;
  inputType: string;
  role: string;
  required: boolean;
  options?: string[];
}

export interface PilotRun {
  pilotRunId: string;
  candidateProfileId: string;
  jobListingId: string;
  runType: string;
  status: string;
  ledgerEntryId: string | null;
  fieldsUnanswered: FormField[];
  startedAtUtc: string;
  completedAtUtc: string | null;
  durationMs: number | null;
  errorMessage: string | null;
}

// ── Recall ────────────────────────────────────────────────────────────────────

export interface RecallAnswer {
  recallAnswerId: string;
  questionLabel: string;
  answerText: string;
  scope: RecallAnswerScope;
  companyName: string | null;
  useCount: number;
  createdAtUtc: string;
  lastUsedAtUtc: string | null;
}

export interface QuestionGroup {
  question: string;
  fieldType: string;
  jobCount: number;
  unblocksAlone: number;
  jobListingIds: string[];
  soloJobListingIds: string[];
  options?: string[];
  companies?: string[];
  jobs?: { jobListingId: string; companyName: string; jobTitle: string; applyUrl: string }[];
}

// ── Deferred jobs ─────────────────────────────────────────────────────────────

export const DeferredReason = {
  CompanyCap:  'COMPANY_CAP',
  InFlightCap: 'IN_FLIGHT_CAP',
  Blocklisted: 'BLOCKLISTED',
  SeniorRole:  'SENIOR_ROLE',
} as const;
export type DeferredReason = (typeof DeferredReason)[keyof typeof DeferredReason];

export interface DeferredJob {
  deferredJobId: string;
  candidateProfileId: string;
  jobListingId: string;
  companyName: string;
  jobTitle: string;
  applyUrl: string;
  fitScore: number | null;
  reason: DeferredReason;
  capDetail: string | null;
  nextEligibleAtUtc: string | null;
  deferredAtUtc: string;
}

// ── Outreach ──────────────────────────────────────────────────────────────────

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
