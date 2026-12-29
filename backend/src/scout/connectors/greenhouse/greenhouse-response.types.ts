export interface GreenhouseJobDepartment {
  id: number;
  name: string;
  child_ids: number[];
  parent_id: number | null;
}

export interface GreenhouseJobOffice {
  id: number;
  name: string;
  location: { name: string } | null;
  child_ids: number[];
  parent_id: number | null;
}

export interface GreenhouseJob {
  id: number;
  title: string;
  updated_at: string;
  location: { name: string };
  departments: GreenhouseJobDepartment[];
  offices: GreenhouseJobOffice[];
  metadata: unknown[] | null;
  absolute_url: string;
  content: string;
}

export interface GreenhouseJobsResponse {
  jobs: GreenhouseJob[];
  meta: { total: number };
}
