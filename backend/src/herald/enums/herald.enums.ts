export enum NotificationChannel {
  Console = 'CONSOLE',
  Email = 'EMAIL',
  SlackWebhook = 'SLACK_WEBHOOK',
  PushNotification = 'PUSH_NOTIFICATION',
}

export enum NotificationEventType {
  ApplicationSubmitted = 'APPLICATION_SUBMITTED',
  ApplicationStatusChanged = 'APPLICATION_STATUS_CHANGED',
  WeeklySummaryReady = 'WEEKLY_SUMMARY_READY',
  HighMatchJobDiscovered = 'HIGH_MATCH_JOB_DISCOVERED',
}
