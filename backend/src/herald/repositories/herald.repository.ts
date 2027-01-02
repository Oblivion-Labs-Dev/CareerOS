import { Injectable } from '@nestjs/common';
import { NotificationDeliveryReceipt } from '../models/notification-delivery-receipt.model';
import { NotificationPayload } from '../models/notification-payload.model';

@Injectable()
export class HeraldRepository {
  private readonly payloads = new Map<string, NotificationPayload>();
  private readonly receipts = new Map<string, NotificationDeliveryReceipt>();

  savePayload(payload: NotificationPayload): void {
    this.payloads.set(payload.notificationPayloadId, payload);
  }

  findPayloadById(notificationPayloadId: string): NotificationPayload | undefined {
    return this.payloads.get(notificationPayloadId);
  }

  findAllPayloads(recipientCandidateProfileId?: string): NotificationPayload[] {
    const all = Array.from(this.payloads.values());
    if (recipientCandidateProfileId) {
      return all.filter((p) => p.recipientCandidateProfileId === recipientCandidateProfileId);
    }
    return all;
  }

  saveReceipt(receipt: NotificationDeliveryReceipt): void {
    this.receipts.set(receipt.receiptId, receipt);
  }

  findReceiptById(receiptId: string): NotificationDeliveryReceipt | undefined {
    return this.receipts.get(receiptId);
  }

  findReceiptsByPayload(notificationPayloadId: string): NotificationDeliveryReceipt[] {
    return Array.from(this.receipts.values()).filter(
      (r) => r.notificationPayloadId === notificationPayloadId,
    );
  }

  findAllReceipts(recipientCandidateProfileId?: string): NotificationDeliveryReceipt[] {
    const all = Array.from(this.receipts.values());
    if (recipientCandidateProfileId) {
      return all.filter((r) => r.recipientCandidateProfileId === recipientCandidateProfileId);
    }
    return all;
  }
}
