export interface IncomeLadderStep {
  label: string;
  jpy: string;
  numericMillion: number;
  percentile: string;
  tone: "muted" | "accent" | "success";
}

export interface MarketBenchmarks {
  currencyNote: string;
  ntaNationalAverageJpy: string;
  ntaNationalMedianJpy: string;
  ntaTop10PercentJpy: string;
  ntaTop1PercentJpy: string;
  tokyoDevOverallMedianJpy: string;
  tokyoDevForeignSubsidiaryMedianJpy: string;
  tokyoDevGlobalRemoteEorMedianJpy: string;
  tier1SeniorStaffRangeJpy: string;
  englishFirstVisaSponsorshipRate: string;
  incomeLadder: IncomeLadderStep[];
}

export interface CompanyTierEntry {
  id: string;
  name: string;
  tier: 1 | 2 | 3;
  tierLabel: string;
  tcRangeJpy: string;
  tcRangeUsdApprox: string;
  compDrivers: string;
  englishOnly: boolean;
  visaSponsorship: boolean;
  notes: string;
  matchAliases: string[];
}

export interface VisaPathway {
  id: string;
  name: string;
  badge: string;
  prTimeline: string;
  requirements: string[];
  perks: string[];
  caveat: string;
}

export interface HspPointOption {
  id: string;
  label: string;
  points: number;
}

export interface HspPointsTable {
  education: HspPointOption[];
  experience: HspPointOption[];
  age: HspPointOption[];
  bonuses: HspPointOption[];
}

export interface CallbackRule {
  title: string;
  detail: string;
}

export interface OutreachChannel {
  channel: string;
  action: string;
  why: string;
}

export interface CallbackPlaybook {
  resumeRules: CallbackRule[];
  outreachChannels: OutreachChannel[];
  interviewTips: CallbackRule[];
  outreachTemplate: string;
}

export interface OfferTrap {
  id: string;
  title: string;
  severity: "danger" | "warning" | "accent";
  summary: string;
  whatToCheck: string;
}

export interface ProfileFit {
  currentTitle: string;
  yearsExperience: number;
  experienceBracketId: string;
  experiencePoints: number;
  highestDegreeId: string;
  highestDegreeLabel: string;
  educationPoints: number;
  hasPhd: boolean;
  hasMasters: boolean;
  hasBachelors: boolean;
  notableCompanies: string[];
  baseHspPointsWithoutAgeOrSalary: number;
  estimatedHspAt18mAge30to34: number;
  estimatedHspAt12mAge30to34: number;
  jSkipEligibleAt20m: boolean;
  suggestedResumeHeader: string;
}

export interface LiveQueuedJob {
  id: string;
  company: string;
  title: string;
  location: string;
  applicationUrl: string;
  matchScore: number;
  tier: number | null;
}

export interface LivePipeline {
  totalJapanJobs: number;
  queued: number;
  submittableQueued: number;
  needsReview: number;
  submitted: number;
  skipped: number;
  minMatchScore: number;
  tier1Queued: number;
  tier2Queued: number;
  otherQueued: number;
  companyCounts: { company: string; count: number; tier: number | null }[];
  topQueuedJobs: LiveQueuedJob[];
}

export interface PlaybookSource {
  title: string;
  scope: string;
}

export interface JapanPlaybookData {
  success: boolean;
  marketBenchmarks: MarketBenchmarks;
  companyTiers: CompanyTierEntry[];
  visaPathways: VisaPathway[];
  hspPointsTable: HspPointsTable;
  callbackPlaybook: CallbackPlaybook;
  offerTraps: OfferTrap[];
  profileFit: ProfileFit;
  livePipeline: LivePipeline;
  sources: PlaybookSource[];
}
