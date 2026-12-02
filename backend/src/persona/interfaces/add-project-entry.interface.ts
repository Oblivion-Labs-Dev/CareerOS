export interface AddProjectEntryInput {
  projectName: string;
  projectDescription: string;
  technologiesUsed: string[];
  projectUrl: string | null;
  repositoryUrl: string | null;
  startDateMonthYear: string;
  endDateMonthYear: string | null;
  isCurrent: boolean;
}
