import { randomUUID } from 'crypto';

export function generatePayloadId(): string {
  return `npld_${randomUUID()}`;
}

export function generateReceiptId(): string {
  return `rcpt_${randomUUID()}`;
}
