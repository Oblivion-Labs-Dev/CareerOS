import { randomUUID } from 'crypto';

export function generateVigilQueueItemId(): string {
  return `vqi_${randomUUID()}`;
}
