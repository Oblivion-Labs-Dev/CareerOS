import { JobBoardSource } from '../enums/scout.enums';

export interface JobBoard {
  jobBoardId: string;
  sourceSystem: JobBoardSource;
  boardSlug: string;
  companyName: string | null;
  isActive: boolean;
  addedAtUtc: Date;
  lastRefreshedAtUtc: Date | null;
  consecutiveFailures?: number;
}
