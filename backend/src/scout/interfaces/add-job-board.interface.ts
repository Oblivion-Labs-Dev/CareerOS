import { JobBoardSource } from '../enums/scout.enums';

export interface AddJobBoardInput {
  sourceSystem: JobBoardSource;
  boardSlug: string;
  companyName: string | null;
}
