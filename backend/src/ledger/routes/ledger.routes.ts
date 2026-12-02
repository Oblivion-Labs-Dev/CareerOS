export const LEDGER_ROUTES = {
  BASE: 'ledger',
  ENTRIES: 'entries',
  ENTRIES_CLEAR: 'entries/clear',
  ENTRY_CHECK: 'entries/check',
  EMAIL_SYNC_STATUS: 'email-sync/status',
  EMAIL_SYNC_RUN: 'email-sync/run',
  ENTRY_BY_ID: 'entries/:applicationTrackerEntryId',
  ENTRY_STAGE: 'entries/:applicationTrackerEntryId/stage',
  ENTRY_TRANSITIONS: 'entries/:applicationTrackerEntryId/transitions',
  ENTRY_RECEIPT: 'entries/:applicationTrackerEntryId/receipt',
} as const;
