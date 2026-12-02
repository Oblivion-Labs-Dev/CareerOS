import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { DispatchNotificationInput } from '../interfaces/dispatch-notification.interface';
import { NotificationDeliveryReceipt } from '../models/notification-delivery-receipt.model';
import { NotificationPayload } from '../models/notification-payload.model';
import { HERALD_ROUTES } from '../routes/herald.routes';
import { HeraldService } from '../services/herald.service';

@Controller(HERALD_ROUTES.BASE)
export class HeraldController {
  constructor(private readonly heraldService: HeraldService) {}

  @Post(HERALD_ROUTES.DISPATCH)
  dispatch(@Body() body: DispatchNotificationInput): NotificationDeliveryReceipt {
    return this.heraldService.dispatch(body);
  }

  @Get(HERALD_ROUTES.PAYLOADS)
  listPayloads(@Query('recipientCandidateProfileId') recipientId?: string): NotificationPayload[] {
    return this.heraldService.listPayloads(recipientId);
  }

  @Get(HERALD_ROUTES.PAYLOAD_BY_ID)
  getPayload(@Param('notificationPayloadId') id: string): NotificationPayload {
    return this.heraldService.getPayloadById(id);
  }

  @Get(HERALD_ROUTES.PAYLOAD_RECEIPTS)
  getReceiptsByPayload(@Param('notificationPayloadId') id: string): NotificationDeliveryReceipt[] {
    return this.heraldService.getReceiptsByPayload(id);
  }

  @Get(HERALD_ROUTES.RECEIPTS)
  listReceipts(@Query('recipientCandidateProfileId') recipientId?: string): NotificationDeliveryReceipt[] {
    return this.heraldService.listReceipts(recipientId);
  }

  @Get(HERALD_ROUTES.RECEIPT_BY_ID)
  getReceipt(@Param('receiptId') id: string): NotificationDeliveryReceipt {
    return this.heraldService.getReceiptById(id);
  }
}
