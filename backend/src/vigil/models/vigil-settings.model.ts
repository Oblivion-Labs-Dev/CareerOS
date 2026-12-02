import { AutoApplyRole } from '../enums/vigil.enums';

export interface VigilSettings {
  enabled: boolean;
  maxPerNight: number;         // hard cap on applications per overnight batch
  minFitScore: number;         // 0–100; jobs below this score are skipped
  enabledRoles: AutoApplyRole[]; // only these roles are eligible for auto-apply
  nightStartHour: number;      // 24h clock, e.g. 22 = 10 PM
  nightEndHour: number;        // 24h clock, e.g. 6  = 6 AM
  updatedAtUtc: Date;
}
