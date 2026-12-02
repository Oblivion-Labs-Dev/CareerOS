// Unified board model: every card on the Dashboard board — whether it comes from a
// Compass match, a Vigil queue item, a Ledger entry, or a Deferred job — is normalized
// into one `BoardCard` shape so a single component can render it and drag-and-drop can
// reason about it generically.
import {
  ApplicationLifecycleStage,
  type ApplicationTrackerEntry,
  type CompassMatch,
  type DeferredJob,
  type VigilQueueItem,
} from '../types';

export type CardKind = 'match' | 'queued' | 'ledger' | 'deferred';

export type ColumnId =
  | 'discovered'
  | 'queued'
  | 'review'
  | 'unconfirmed'
  | 'submitted'
  | 'capped'
  | 'filtered';

export interface BoardCard {
  id: string; // `${kind}:${entityId}` — stable drag id
  entityId: string; // jobListingId | vigilQueueItemId | applicationTrackerEntryId | deferredJobId
  kind: CardKind;
  column: ColumnId;
  candidateProfileId: string;
  jobListingId: string | null;
  title: string;
  company: string;
  applyUrl: string;
  fitScore: number | null;
  raw: CompassMatch | VigilQueueItem | ApplicationTrackerEntry | DeferredJob;
}

// ── Adapters ──────────────────────────────────────────────────────────────────

export function matchToCard(m: CompassMatch): BoardCard {
  return {
    id: `match:${m.jobListingId}`,
    entityId: m.jobListingId,
    kind: 'match',
    column: 'discovered',
    candidateProfileId: m.candidateProfileId,
    jobListingId: m.jobListingId,
    title: m.jobTitle,
    company: m.companyName,
    applyUrl: m.applyUrl,
    fitScore: m.matchScore,
    raw: m,
  };
}

export function queueItemToCard(q: VigilQueueItem, column: ColumnId = 'queued'): BoardCard {
  return {
    id: `queued:${q.vigilQueueItemId}`,
    entityId: q.vigilQueueItemId,
    kind: 'queued',
    column,
    candidateProfileId: q.candidateProfileId,
    jobListingId: q.jobListingId,
    title: q.jobTitle,
    company: q.companyName,
    applyUrl: q.applyUrl,
    fitScore: q.fitScore,
    raw: q,
  };
}

const STAGE_COLUMN: Partial<Record<ApplicationLifecycleStage, ColumnId>> = {
  [ApplicationLifecycleStage.NeedsReview]: 'review',
  [ApplicationLifecycleStage.SubmissionUnknown]: 'unconfirmed',
  [ApplicationLifecycleStage.Submitted]: 'submitted',
};

export function entryToCard(e: ApplicationTrackerEntry): BoardCard {
  return {
    id: `ledger:${e.applicationTrackerEntryId}`,
    entityId: e.applicationTrackerEntryId,
    kind: 'ledger',
    column: STAGE_COLUMN[e.currentLifecycleStage] ?? 'submitted',
    candidateProfileId: e.candidateProfileId,
    jobListingId: e.jobListingId,
    title: e.jobTitle,
    company: e.companyName,
    applyUrl: e.applyUrl,
    fitScore: null,
    raw: e,
  };
}

export function deferredToCard(j: DeferredJob, column: ColumnId): BoardCard {
  return {
    id: `deferred:${j.deferredJobId}`,
    entityId: j.deferredJobId,
    kind: 'deferred',
    column,
    candidateProfileId: j.candidateProfileId,
    jobListingId: j.jobListingId,
    title: j.jobTitle,
    company: j.companyName,
    applyUrl: j.applyUrl,
    fitScore: j.fitScore,
    raw: j,
  };
}

// ── Drop resolution ─────────────────────────────────────────────────────────
// Pure function: given a dragged card and the column it was dropped on, decide what
// should happen. The Dashboard executes the returned action via React Query hooks.

export type DropAction =
  | { type: 'noop'; reason?: string }
  | { type: 'enqueue' }
  | { type: 'setStage'; stage: ApplicationLifecycleStage };

const COLUMN_TO_STAGE: Partial<Record<ColumnId, ApplicationLifecycleStage>> = {
  review: ApplicationLifecycleStage.NeedsReview,
  unconfirmed: ApplicationLifecycleStage.SubmissionUnknown,
  submitted: ApplicationLifecycleStage.Submitted,
};

export function resolveDrop(card: BoardCard, target: ColumnId): DropAction {
  if (card.column === target) return { type: 'noop' };

  // Dropping into Queued = schedule a real (re-)application.
  if (target === 'queued') {
    if (card.kind === 'queued') return { type: 'noop', reason: 'Already queued' };
    return { type: 'enqueue' };
  }

  // Dropping into a ledger-status column = manually set that status. Only ledger-backed
  // cards can have a lifecycle stage; everything else snaps back.
  const stage = COLUMN_TO_STAGE[target];
  if (stage) {
    if (card.kind === 'ledger') return { type: 'setStage', stage };
    return { type: 'noop', reason: 'Only tracked applications can change status' };
  }

  // Discovered / Capped / Filtered are system-populated — can't drop into them.
  return { type: 'noop', reason: "Can't move cards into this column" };
}

// Senior/lead/management titles the user handles manually — mirrors the backend's
// isSeniorRole (blocklist.config.ts) so Discovered matches what autopilot would skip.
const SENIOR_RE = /\b(senior|sr\.?|lead|staff|principal|director|head of|vp\b|vice president|engineering manager|chief)\b/i;

export function isSeniorRole(jobTitle: string): boolean {
  return SENIOR_RE.test(jobTitle);
}

export const COLUMN_LABEL: Record<ColumnId, string> = {
  discovered: 'Discovered',
  queued: 'Queued',
  review: 'Needs Review',
  unconfirmed: 'Not Confirmed (No Email)',
  submitted: 'Submitted',
  capped: 'Company Capped',
  filtered: 'Filtered Out',
};
