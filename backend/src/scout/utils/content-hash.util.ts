import { createHash } from 'crypto';

export function computeContentHash(fields: {
  jobTitle: string;
  locationText: string;
  descriptionText: string;
  applyUrl: string;
}): string {
  const raw = [fields.jobTitle, fields.locationText, fields.descriptionText, fields.applyUrl].join('\x00');
  return createHash('sha256').update(raw).digest('hex').slice(0, 16);
}
