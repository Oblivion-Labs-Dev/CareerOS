import { randomUUID } from 'crypto';

export function generateJobBoardId(): string {
  return `jbd_${randomUUID()}`;
}

export function generateJobListingId(): string {
  return `jbl_${randomUUID()}`;
}
