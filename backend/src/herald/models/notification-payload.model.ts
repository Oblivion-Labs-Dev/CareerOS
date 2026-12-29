import { NotificationChannel, NotificationEventType } from '../enums/herald.enums';

export interface NotificationPayload {
  notificationPayloadId: string;
  recipientCandidateProfileId: string;
  notificationChannel: NotificationChannel;
  notificationEventType: NotificationEventType;
  subjectLine: string;
  bodyText: string;
  scheduledDeliveryAtUtc: Date | null;
  createdAtUtc: Date;
}
