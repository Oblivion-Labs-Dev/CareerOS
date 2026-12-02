export const SCOUT_ROUTES = {
  BASE: 'scout',
  BOARDS: 'boards',
  BOARDS_REFRESH_ALL: 'boards/refresh-all',
  BOARD_REFRESH: 'boards/:jobBoardId/refresh',
  JOBS: 'jobs',
  JOBS_CLEAR: 'jobs/clear',
  JOB_BY_ID: 'jobs/:jobListingId',
  JOB_PAY: 'jobs/:jobListingId/pay',
} as const;
