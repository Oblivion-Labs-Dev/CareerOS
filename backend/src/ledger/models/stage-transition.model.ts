import { ApplicationLifecycleStage } from '../enums/ledger.enums';

export interface StageTransition {
  transitionId: string;
  applicationTrackerEntryId: string;
  previousLifecycleStage: ApplicationLifecycleStage;
  newLifecycleStage: ApplicationLifecycleStage;
  transitionedAtUtc: Date;
  note: string | null;
}
