import { randomUUID } from 'crypto';

export function generateEntryId(): string {
  return `ate_${randomUUID()}`;
}

export function generateTransitionId(): string {
  return `trn_${randomUUID()}`;
}
