import { AutoApplyRole } from '../enums/vigil.enums';

export interface UpdateVigilSettingsInput {
  enabled?: boolean;
  maxPerNight?: number;
  minFitScore?: number;
  enabledRoles?: AutoApplyRole[];
  nightStartHour?: number;
  nightEndHour?: number;
}
