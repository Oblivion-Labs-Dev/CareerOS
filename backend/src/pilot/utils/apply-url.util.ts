export function buildGreenhouseApplyUrl(boardSlug: string, sourceJobId: string): string {
  return `https://job-boards.greenhouse.io/${boardSlug}/jobs/${sourceJobId}`;
}
