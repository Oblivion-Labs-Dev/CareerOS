import { ApplicationLifecycleStage } from '../enums/ledger.enums';

export interface UpdateStageInput {
  newLifecycleStage: ApplicationLifecycleStage;
  note?: string;
}
