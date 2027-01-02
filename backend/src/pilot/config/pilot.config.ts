import { join } from 'path';

export const PILOT_CONFIG = {
  pageLoadTimeoutMs: 20_000,
  fieldFillDelayMs: 150,
  screenshotsDir: join(process.cwd(), 'screenshots'),
  screenshotFileName: 'pilot-latest.png',
  // Debug screenshots are not served anywhere, so we only keep the most recent few
  // and delete older ones after each run to stop the folder growing without bound.
  screenshotRetention: 20,
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
} as const;
