export interface AshbyJob {
  id: string;
  title: string;
  department: string | null;
  team: string | null;
  location: string | null;
  publishedAt: string | null;
  isRemote: boolean;
  workplaceType: string | null;
  jobUrl: string;
  applyUrl: string;
  descriptionHtml: string | null;
  descriptionPlain: string | null;
}

export interface AshbyJobBoardResponse {
  jobs: AshbyJob[];
  apiVersion?: string;
}
