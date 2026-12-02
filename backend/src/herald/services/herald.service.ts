import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConsoleChannel } from '../channels/console.channel';
import { NotificationChannel } from '../enums/herald.enums';
import { DispatchNotificationInput } from '../interfaces/dispatch-notification.interface';
import { NotificationDeliveryReceipt } from '../models/notification-delivery-receipt.model';
import { NotificationPayload } from '../models/notification-payload.model';
import { HeraldRepository } from '../repositories/herald.repository';
import { generatePayloadId } from '../utils/herald-id.util';

@Injectable()
export class HeraldService {
  private readonly logger = new Logger(HeraldService.name);

  constructor(
    private readonly heraldRepository: HeraldRepository,
    private readonly consoleChannel: ConsoleChannel,
  ) {}

  dispatch(input: DispatchNotificationInput): NotificationDeliveryReceipt {
    const payload: NotificationPayload = {
      notificationPayloadId: generatePayloadId(),
      recipientCandidateProfileId: input.recipientCandidateProfileId,
      notificationChannel: input.notificationChannel,
      notificationEventType: input.notificationEventType,
      subjectLine: input.subjectLine,
      bodyText: input.bodyText,
      scheduledDeliveryAtUtc: input.scheduledDeliveryAtUtc ?? null,
      createdAtUtc: new Date(),
    };
    this.heraldRepository.savePayload(payload);

    const receipt = this.deliver(payload);
    this.heraldRepository.saveReceipt(receipt);

    this.logger.log(
      `Dispatched ${payload.notificationEventType} → ${payload.notificationChannel} [${receipt.receiptId}]`,
    );
    return receipt;
  }

  private deliver(payload: NotificationPayload): NotificationDeliveryReceipt {
    switch (payload.notificationChannel) {
      case NotificationChannel.Console:
        return this.consoleChannel.deliver(payload);
      default:
        // Channel not yet implemented — fall back to console so nothing is silently swallowed
        this.logger.warn(
          `Channel '${payload.notificationChannel}' not implemented; falling back to Console`,
        );
        return this.consoleChannel.deliver({ ...payload, notificationChannel: NotificationChannel.Console });
    }
  }

  listPayloads(recipientCandidateProfileId?: string): NotificationPayload[] {
    return this.heraldRepository.findAllPayloads(recipientCandidateProfileId);
  }

  getPayloadById(notificationPayloadId: string): NotificationPayload {
    const payload = this.heraldRepository.findPayloadById(notificationPayloadId);
    if (!payload) throw new NotFoundException(`NotificationPayload ${notificationPayloadId} not found`);
    return payload;
  }

  listReceipts(recipientCandidateProfileId?: string): NotificationDeliveryReceipt[] {
    return this.heraldRepository.findAllReceipts(recipientCandidateProfileId);
  }

  getReceiptById(receiptId: string): NotificationDeliveryReceipt {
    const receipt = this.heraldRepository.findReceiptById(receiptId);
    if (!receipt) throw new NotFoundException(`NotificationDeliveryReceipt ${receiptId} not found`);
    return receipt;
  }

  getReceiptsByPayload(notificationPayloadId: string): NotificationDeliveryReceipt[] {
    this.getPayloadById(notificationPayloadId); // throws 404 if missing
    return this.heraldRepository.findReceiptsByPayload(notificationPayloadId);
  }
}
