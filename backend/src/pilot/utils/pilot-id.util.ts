import { randomUUID } from 'crypto';

export function generatePilotRunId(): string {
  return `plr_${randomUUID()}`;
}
