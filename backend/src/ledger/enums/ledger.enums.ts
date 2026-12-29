export enum ApplicationLifecycleStage {
  // ── Automation stages ────────────────────────────────────────────────────
  Queued = 'QUEUED',               // in Vigil queue, not yet attempted
  Applying = 'APPLYING',           // browser active, form being filled (has submitAttemptedAtUtc once submit clicked)
  DraftReady = 'DRAFT_READY',      // form filled, staged for user review before submit
  ActionRequired = 'ACTION_REQUIRED', // blocked by CAPTCHA or missing 1-2 required fields — user can open pre-filled form
  // ── Outcome stages ───────────────────────────────────────────────────────
  Submitted = 'SUBMITTED',         // confirmed: URL/text proof of delivery
  SubmissionUnknown = 'SUBMISSION_UNKNOWN', // submit was clicked, no confirmation — never auto-retried
  NeedsReview = 'NEEDS_REVIEW',    // retryable: blocked by unanswered fields or recoverable error
  Ineligible = 'INELIGIBLE',       // barred: sponsorship requirement, role excluded, etc.
  // ── Post-submit stages ───────────────────────────────────────────────────
  AcknowledgedByEmployer = 'ACKNOWLEDGED_BY_EMPLOYER',
  InterviewScheduled = 'INTERVIEW_SCHEDULED',
  Rejected = 'REJECTED',
  OfferReceived = 'OFFER_RECEIVED',
  Withdrawn = 'WITHDRAWN',
}
