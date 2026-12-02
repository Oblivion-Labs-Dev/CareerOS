import { AutopilotState } from '../enums/autopilot.enums';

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
  currentJobId: string | null;       // jobListingId currently being processed
  currentItemId: string | null;      // vigilQueueItemId currently being processed
  startedAtUtc: Date | null;
  lastActivityAtUtc: Date | null;
  dailyCampaign?: DailyCampaignStatus;
}
