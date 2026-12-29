import { NotificationChannel } from '../enums/herald.enums';

export interface NotificationDeliveryReceipt {
  receiptId: string;
  notificationPayloadId: string;
  recipientCandidateProfileId: string;
  notificationChannel: NotificationChannel;
  deliveredAtUtc: Date;
  externalDeliveryConfirmationId: string | null;
}
