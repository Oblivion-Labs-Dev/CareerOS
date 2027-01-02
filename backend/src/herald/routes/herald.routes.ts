export const HERALD_ROUTES = {
  BASE: 'herald',
  PAYLOADS: 'payloads',
  PAYLOAD_BY_ID: 'payloads/:notificationPayloadId',
  PAYLOAD_RECEIPTS: 'payloads/:notificationPayloadId/receipts',
  RECEIPTS: 'receipts',
  RECEIPT_BY_ID: 'receipts/:receiptId',
  DISPATCH: 'dispatch',
} as const;
