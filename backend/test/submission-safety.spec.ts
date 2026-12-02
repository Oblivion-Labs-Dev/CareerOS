import { afterAll, describe, expect, it } from 'vitest';
import { DatabaseService } from '../src/database/database.service';
import { ApplicationLifecycleStage } from '../src/ledger/enums/ledger.enums';
import { LedgerRepository } from '../src/ledger/repositories/ledger.repository';
import { LedgerService } from '../src/ledger/services/ledger.service';
import { validateCrossFieldConsistency } from '../src/pilot/safety/cross-field-validator.util';
import { SubmissionPolicy } from '../src/pilot/safety/submission-policy.util';
import { buildTestProfile, cleanupTestDb, createTestDb } from './helpers';

describe('Submission Safety (Cross-Field Validator, 4-Gate Policy, Crash Recovery & Receipts)', () => {
  let dbService: DatabaseService | null = null;
  let dbPath = '';

  afterAll(() => {
    cleanupTestDb(dbService, dbPath);
  });

  it('detects visa, work authorization, ITAR, and salary contradictions against candidate profile', () => {
    const profile = buildTestProfile({
      minimumAnnualSalaryUsd: 160000,
      workAuthorization: {
        authorizedToWorkInUS: false,
        requiresVisaSponsorship: true,
      },
    });

    const report = validateCrossFieldConsistency(
      [
        { fieldId: 'f1', fieldLabel: 'Are you legally authorized to work in the United States?', answer: 'Yes' },
        { fieldId: 'f2', fieldLabel: 'Will you now or in the future require sponsorship?', answer: 'No' },
        { fieldId: 'f3', fieldLabel: 'Are you a U.S. Citizen under ITAR rules?', answer: 'Yes' },
        { fieldId: 'f4', fieldLabel: 'Expected Annual Salary', answer: '80000' },
      ],
      profile,
    );

    expect(report.hasBlockingContradiction).toBe(true);
    const rules = report.contradictions.map((c) => c.rule);
    expect(rules).toContain('WORK_AUTH_PROFILE_MISMATCH');
    expect(rules).toContain('SPONSORSHIP_PROFILE_MISMATCH');
    expect(rules).toContain('CITIZENSHIP_ITAR_CONTRADICTION');
    expect(rules).toContain('SALARY_BELOW_MINIMUM');
  });

  it('enforces 4-Gate SubmissionPolicy (FILLED != READY_TO_SUBMIT)', () => {
    const profile = buildTestProfile();

    // Unrelated clean fields -> READY_TO_SUBMIT
    const clean = SubmissionPolicy.evaluate({
      filledFields: [
        { fieldId: 'email', fieldLabel: 'Email', answer: 'alex.rivera@example.com', provenance: 'PROFILE', required: true },
      ],
      unansweredFields: [],
      profile,
    });
    expect(clean.decision).toBe('READY_TO_SUBMIT');
    expect(clean.canAutoSubmit).toBe(true);

    // Ungrounded LLM answer on sensitive visa field -> BLOCKED
    const blocked = SubmissionPolicy.evaluate({
      filledFields: [
        {
          fieldId: 'visa',
          fieldLabel: 'Will you require visa sponsorship?',
          answer: 'No',
          provenance: 'LLM_SUGGESTED',
          required: true,
        },
      ],
      unansweredFields: [],
      profile,
    });
    expect(blocked.decision).toBe('BLOCKED');
    expect(blocked.canAutoSubmit).toBe(false);

    // Visible CAPTCHA -> NEEDS_REVIEW (never bypassed)
    const captcha = SubmissionPolicy.evaluate({
      filledFields: [],
      unansweredFields: [],
      profile,
      domIssues: { hasCaptcha: true },
    });
    expect(captcha.decision).toBe('NEEDS_REVIEW');
    expect(captcha.canAutoSubmit).toBe(false);
  });

  it('recovers orphaned APPLYING rows based on submitAttemptedAt and saves SubmissionReceipts', () => {
    const setup = createTestDb('ledger-safety');
    dbService = setup.dbService;
    dbPath = setup.dbPath;

    const repo = new LedgerRepository(dbService);
    const ledger = new LedgerService(repo);
    const profile = buildTestProfile();

    const attempted = ledger.createEntry({
      candidateProfileId: profile.candidateProfileId,
      jobListingId: 'job_attempted',
      companyName: 'Stripe',
      jobTitle: 'Backend Engineer',
      applyUrl: 'https://boards.greenhouse.io/stripe/jobs/999?utm_source=x',
    });
    ledger.updateStage(attempted.applicationTrackerEntryId, {
      newLifecycleStage: ApplicationLifecycleStage.Applying,
    });
    ledger.stampSubmitAttempted(attempted.applicationTrackerEntryId);

    const notAttempted = ledger.createEntry({
      candidateProfileId: profile.candidateProfileId,
      jobListingId: 'job_not_attempted',
      companyName: 'Databricks',
      jobTitle: 'Backend Engineer',
      applyUrl: 'https://boards.greenhouse.io/databricks/jobs/888',
    });
    // Force stage to Applying directly without submitAttemptedAtUtc to simulate pre-click crash
    repo.saveEntry({
      ...notAttempted,
      currentLifecycleStage: ApplicationLifecycleStage.Applying,
      submitAttemptedAtUtc: null,
    });

    // Simulate process restart crash recovery hook
    repo.onModuleInit();

    expect(ledger.getEntryById(attempted.applicationTrackerEntryId).currentLifecycleStage).toBe(
      ApplicationLifecycleStage.SubmissionUnknown,
    );
    expect(ledger.getEntryById(notAttempted.applicationTrackerEntryId).currentLifecycleStage).toBe(
      ApplicationLifecycleStage.NeedsReview,
    );

    const receipt = ledger.saveReceipt({
      candidateProfileId: profile.candidateProfileId,
      ledgerEntryId: attempted.applicationTrackerEntryId,
      pilotRunId: 'run_1',
      jobListingId: 'job_attempted',
      companyName: 'Stripe',
      jobTitle: 'Backend Engineer',
      applyUrl: attempted.applyUrl,
      resumeFileId: 'res_1',
      resumeFilename: 'alex_backend.pdf',
      filledQa: [{ fieldLabel: 'Email', answer: 'alex.rivera@example.com', provenance: 'PROFILE' }],
      preSubmitScreenshot: null,
      confirmationScreenshot: null,
      policyDecision: 'READY_TO_SUBMIT',
    });
    expect(ledger.getReceipt(attempted.applicationTrackerEntryId).receiptId).toBe(receipt.receiptId);
  });
});
