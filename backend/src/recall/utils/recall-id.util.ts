import { randomUUID } from 'crypto';

export function generateRecallAnswerId(): string {
  return `rca_${randomUUID()}`;
}
