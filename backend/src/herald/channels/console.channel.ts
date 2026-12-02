import { Injectable, Logger } from '@nestjs/common';
import { NotificationChannel } from '../enums/herald.enums';
import { NotificationDeliveryReceipt } from '../models/notification-delivery-receipt.model';
import { NotificationPayload } from '../models/notification-payload.model';
import { generateReceiptId } from '../utils/herald-id.util';

@Injectable()
export class ConsoleChannel {
  private readonly logger = new Logger('Herald:Console');

  deliver(payload: NotificationPayload): NotificationDeliveryReceipt {
    this.logger.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    this.logger.log(`[${payload.notificationEventType}] ${payload.subjectLine}`);
    this.logger.log(payload.bodyText);
    this.logger.log(`Recipient: ${payload.recipientCandidateProfileId}`);
    this.logger.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);

    return {
      receiptId: generateReceiptId(),
      notificationPayloadId: payload.notificationPayloadId,
      recipientCandidateProfileId: payload.recipientCandidateProfileId,
      notificationChannel: NotificationChannel.Console,
      deliveredAtUtc: new Date(),
      externalDeliveryConfirmationId: null,
    };
  }
}
