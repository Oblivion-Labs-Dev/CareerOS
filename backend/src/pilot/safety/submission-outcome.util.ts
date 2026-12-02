import { createHash } from 'crypto';
import { ApplicationLifecycleStage } from '../../ledger/enums/ledger.enums';
import { ApplicationTrackerEntry } from '../../ledger/models/application-tracker-entry.model';
import { canonicalizeUrl } from '../../scout/utils/dedup.util';

/**
 * CareerOS Idempotency Invariant:
 * Once submitAttemptedAt is recorded or an application enters these stages,
 * automated loops MUST NEVER re-enqueue or auto-retry it.
 */
export const NEVER_REQUEUE_STAGES = new Set<ApplicationLifecycleStage>([
  ApplicationLifecycleStage.Submitted,
  ApplicationLifecycleStage.Rejected,
  ApplicationLifecycleStage.SubmissionUnknown,
  ApplicationLifecycleStage.Applying,
  ApplicationLifecycleStage.AcknowledgedByEmployer,
  ApplicationLifecycleStage.InterviewScheduled,
  ApplicationLifecycleStage.OfferReceived,
]);

export function requeueRefusalReason(entry: ApplicationTrackerEntry): string | null {
  if (NEVER_REQUEUE_STAGES.has(entry.currentLifecycleStage)) {
    return `Refusing auto-requeue: entry is in protected stage ${entry.currentLifecycleStage}`;
  }
  if (entry.submitAttemptedAtUtc !== null) {
    return `Refusing auto-requeue: submitAttemptedAt already recorded (${entry.submitAttemptedAtUtc.toISOString()})`;
  }
  return null;
}

/**
 * Safety gate for external ATS submissions:
 * Under test/Vitest/dev environments, refuses clicking real external submit buttons
 * unless ZAPPLY_LIVE_APPLY=1 (or URL is localhost/127.0.0.1/file://).
 */
export function liveSubmissionRefusalReason(targetUrl: string): string | null {
  const isLoopback = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)|^file:\/\//i.test(targetUrl);
  if (isLoopback) return null;

  const isTestEnv =
    Boolean(process.env.VITEST) ||
    ['test', 'testing'].includes((process.env.NODE_ENV ?? '').toLowerCase());
  const liveFlag = (process.env.ZAPPLY_LIVE_APPLY ?? '').trim();

  if (isTestEnv && liveFlag !== '1') {
    return 'Refused external live submission inside test environment (set ZAPPLY_LIVE_APPLY=1 to override)';
  }
  return null;
}

/**
 * Computes a stable atomic claim key across duplicate DB rows for the same ATS posting.
 */
export function canonicalPostingClaimKey(applyUrl: string, jobListingId: string): string {
  const canonical = canonicalizeUrl(applyUrl);
  if (!canonical) return `job:${jobListingId}`;

  // Extract stable ATS posting tokens where possible
  const ghMatch = canonical.match(/(?:gh_jid=|\/jobs\/)(\d+)/i);
  if (canonical.includes('greenhouse') && ghMatch?.[1]) {
    return createHash('sha256').update(`gh:${ghMatch[1]}`).digest('hex').slice(0, 24);
  }
  const leverMatch = canonical.match(/jobs\.lever\.co\/[^/]+\/([a-f0-9-]{8,})/i);
  if (leverMatch?.[1]) {
    return createHash('sha256').update(`lever:${leverMatch[1]}`).digest('hex').slice(0, 24);
  }
  const ashbyMatch = canonical.match(/jobs\.ashbyhq\.com\/[^/]+\/([a-f0-9-]{8,})/i);
  if (ashbyMatch?.[1]) {
    return createHash('sha256').update(`ashby:${ashbyMatch[1]}`).digest('hex').slice(0, 24);
  }

  return createHash('sha256').update(`url:${canonical}`).digest('hex').slice(0, 24);
}
