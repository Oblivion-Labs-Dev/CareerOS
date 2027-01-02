import { ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { existsSync, mkdirSync } from 'fs';
import { readdir, stat, unlink } from 'fs/promises';
import { join } from 'path';
import { Browser, BrowserContext, Page, chromium } from 'playwright';
import { HeraldService } from '../../herald/services/herald.service';
import { NotificationChannel, NotificationEventType } from '../../herald/enums/herald.enums';
import { LedgerService } from '../../ledger/services/ledger.service';
import { ApplicationLifecycleStage } from '../../ledger/enums/ledger.enums';
import { OracleService } from '../../oracle/services/oracle.service';
import { PersonaService } from '../../persona/services/persona.service';
import { AutoApplyProfileLabel } from '../../persona/models/candidate-profile.model';
import { selectBestProfileForJob } from '../../persona/utils/profile-matcher.util';
import { AnswerResolverService } from '../../recall/services/answer-resolver.service';
import { RecallService } from '../../recall/services/recall.service';
import { ScoutService } from '../../scout/services/scout.service';
import { PILOT_CONFIG } from '../config/pilot.config';
import { FormFieldType, PilotMode, PilotRunStatus } from '../enums/pilot.enums';
import { StartDryRunInput } from '../interfaces/start-dry-run.interface';
import { StartLiveRunInput } from '../interfaces/start-live-run.interface';
import { FormField } from '../models/form-field.model';
import { PilotRun } from '../models/pilot-run.model';
import { PilotRepository } from '../repositories/pilot.repository';
import { GreenhouseVerificationService } from './greenhouse-verification.service';
import { generatePilotRunId } from '../utils/pilot-id.util';
import { ResumeMatchContext, selectBestResumeForJob } from '../utils/resume-matcher.util';

type RawFieldData = {
  fieldLabel: string;
  fieldId: string;
  tagName: string;
  inputType: string;
  role: string;
  required: boolean;
  groupName?: string | null;
  groupLabel?: string | null;
  options?: string[];
};

type FillResult = {
  mappedFields: FormField[];
  filledFields: FormField[];
  unansweredFields: FormField[];
};

function toFormFieldType(tagName: string, inputType: string, role: string): FormFieldType {
  if (tagName === 'textarea') return FormFieldType.Textarea;
  if (tagName === 'select') return FormFieldType.Select;
  if (role === 'combobox') return FormFieldType.Combobox;
  if (inputType === 'checkbox') return FormFieldType.Checkbox;
  if (inputType === 'radio') return FormFieldType.Radio;
  if (inputType === 'file') return FormFieldType.File;
  return FormFieldType.Text;
}

// Injected into every page — removes the most common headless-browser tells
const ANTI_DETECTION_SCRIPT = `
  Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
  Object.defineProperty(navigator, 'plugins', {
    get: () => [
      { name: 'Chrome PDF Plugin' }, { name: 'Chrome PDF Viewer' },
      { name: 'Native Client' },
    ],
  });
  Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });
  if (!window.chrome) window.chrome = { runtime: {} };
`;

@Injectable()
export class PilotService implements OnModuleDestroy {
  private readonly logger = new Logger(PilotService.name);
  private browser: Browser | null = null;
  private browserContext: BrowserContext | null = null;
  private contextResets = 0;

  constructor(
    private readonly pilotRepository: PilotRepository,
    private readonly scoutService: ScoutService,
    private readonly personaService: PersonaService,
    private readonly answerResolverService: AnswerResolverService,
    private readonly recallService: RecallService,
    private readonly ledgerService: LedgerService,
    private readonly heraldService: HeraldService,
    private readonly oracleService: OracleService,
    private readonly greenhouseVerificationService: GreenhouseVerificationService,
  ) {
    mkdirSync(PILOT_CONFIG.screenshotsDir, { recursive: true });
  }

  private async closeBrowserSafely(): Promise<void> {
    const ctx = this.browserContext;
    const br = this.browser;
    this.browserContext = null;
    this.browser = null;
    if (ctx) {
      await Promise.race([
        ctx.close().catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]);
    }
    if (br) {
      await Promise.race([
        br.close().catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 5000)),
      ]);
      try {
        if (br.isConnected()) {
          const proc = (br as unknown as { process?: () => { kill?: (sig: string) => void } | null }).process?.();
          proc?.kill?.('SIGKILL');
        }
      } catch {
        /* process already exited */
      }
    }
  }

  async forceCloseBrowser(): Promise<void> {
    this.contextResets = 0;
    await this.closeBrowserSafely();
  }

  async onModuleDestroy() {
    await this.closeBrowserSafely();
  }

  async resetBrowserContext(): Promise<void> {
    const ctx = this.browserContext;
    this.browserContext = null;
    if (ctx) {
      await Promise.race([
        ctx.close().catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]);
    }
    this.contextResets++;
    if (this.contextResets >= 25 || !this.browser?.isConnected()) {
      this.contextResets = 0;
      await this.closeBrowserSafely();
    }
  }

  // ── Browser lifecycle ─────────────────────────────────────────────────────

  private async getBrowserContext(): Promise<BrowserContext> {
    if (!this.browser || !this.browser.isConnected()) {
      if (this.browser || this.browserContext) {
        await this.closeBrowserSafely();
      }
      // Use chromium.launch (not launchPersistentContext) so Chrome runs truly
      // headless with no window and no macOS focus steal — same as CareerOS autopilot.
      this.browser = await chromium.launch({
        headless: true,
        args: [
          '--disable-blink-features=AutomationControlled',
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-http2',
          '--disable-features=IsolateOrigins,site-per-process',
          '--disable-gpu',
          '--disable-gpu-process-crash-limit',
          '--disable-software-rasterizer',
          '--disable-accelerated-2d-canvas',
          '--disable-background-networking',
          '--disable-background-timer-throttling',
          '--disable-extensions',
          '--disable-sync',
          '--mute-audio',
          '--no-first-run',
          '--renderer-process-limit=1',
        ],
      });
      this.browser.on('disconnected', () => {
        this.browser = null;
        this.browserContext = null;
      });
    }
    if (!this.browserContext) {
      this.browserContext = await this.browser.newContext({
        userAgent: PILOT_CONFIG.userAgent,
        viewport: { width: 1280, height: 900 },
        locale: 'en-US',
        timezoneId: 'America/New_York',
        extraHTTPHeaders: { 'Accept-Language': 'en-US,en;q=0.9' },
        ignoreHTTPSErrors: true,
      });
      this.browserContext.on('close', () => {
        this.browserContext = null;
      });
    }
    return this.browserContext;
  }

  private async openPage(): Promise<Page> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const ctx = await this.getBrowserContext();
        const page = await ctx.newPage();
        await page.addInitScript(ANTI_DETECTION_SCRIPT);
        return page;
      } catch (err) {
        this.logger.warn(`Page creation failed (attempt ${attempt + 1}): ${(err as Error).message} — refreshing browser`);
        // Force-reset so getBrowserContext() creates a fresh one
        await this.closeBrowserSafely();
        if (attempt === 1) throw err;
      }
    }
    throw new Error('Could not create page');
  }

  // Capture a screenshot, then delete older ones so the folder keeps only the most
  // recent PILOT_CONFIG.screenshotRetention files. Screenshots are debug-only
  // artifacts (never served), so this bounds disk usage to a few MB.
  private async captureScreenshot(page: Page, path: string): Promise<void> {
    await page.screenshot({ path });
    await this.pruneScreenshots();
  }

  private async pruneScreenshots(): Promise<void> {
    try {
      const dir = PILOT_CONFIG.screenshotsDir;
      const files = await readdir(dir);
      const pngs = files.filter((f) => f.endsWith('.png'));
      if (pngs.length <= PILOT_CONFIG.screenshotRetention) return;

      const withTimes = await Promise.all(
        pngs.map(async (f) => ({ f, mtime: (await stat(join(dir, f))).mtimeMs })),
      );
      withTimes.sort((a, b) => b.mtime - a.mtime); // newest first
      await Promise.all(
        withTimes
          .slice(PILOT_CONFIG.screenshotRetention)
          .map(({ f }) => unlink(join(dir, f)).catch(() => {})),
      );
    } catch (err) {
      this.logger.warn(`Failed to prune screenshots: ${(err as Error).message}`);
    }
  }

  // ── Public API ────────────────────────────────────────────────────────────

  private resolveActiveProfile(
    canonicalProfileId: string,
    job: ResumeMatchContext,
    explicitApplyProfileId?: string | null,
    explicitLabel?: AutoApplyProfileLabel | null,
  ) {
    const allProfiles = this.personaService.getAllProfiles();
    const matched = selectBestProfileForJob(job, allProfiles);
    const activeProfileId = explicitApplyProfileId || matched.profileId || canonicalProfileId;
    let profile: ReturnType<PersonaService['getProfileById']>;
    try {
      profile = this.personaService.getProfileById(activeProfileId);
    } catch {
      profile = this.personaService.getProfileById(canonicalProfileId);
    }
    const profileLabel: AutoApplyProfileLabel = explicitLabel ?? matched.label;
    this.logger.log(
      `Profile selected for ${job.companyName ?? 'candidate'} / ${job.jobTitle}: ${profileLabel} (${profile.candidateProfileId}, ${matched.reason})`,
    );
    return { profile, profileLabel };
  }

  async openForUser(input: {
    candidateProfileId: string;
    jobListingId?: string;
    applyUrl?: string;
    applyProfileId?: string | null;
    profileLabel?: AutoApplyProfileLabel | null;
    companyName?: string;
    jobTitle?: string;
  }): Promise<{ opened: boolean; url: string; profileLabel: string }> {
    let listing: ReturnType<ScoutService['getJobById']> | null = null;
    if (input.jobListingId) {
      try {
        listing = this.scoutService.getJobById(input.jobListingId);
      } catch { /* job may no longer be in Scout; fall back to applyUrl */ }
    }
    const targetUrl = listing?.applyUrl ?? input.applyUrl ?? '';
    if (!targetUrl) {
      throw new NotFoundException('No applyUrl available for this job');
    }

    const matchCtx: ResumeMatchContext = {
      jobTitle: listing?.jobTitle ?? input.jobTitle ?? '',
      departmentName: listing?.departmentName ?? null,
      descriptionText: listing?.descriptionText ?? null,
      companyName: listing?.companyName ?? input.companyName ?? '',
    };
    const { profile, profileLabel } = this.resolveActiveProfile(
      input.candidateProfileId,
      matchCtx,
      input.applyProfileId,
      input.profileLabel,
    );
    const { absoluteResumePath, resumeReady, primaryResume } = this.resolveResume(profile.candidateProfileId, matchCtx);

    const headedBrowser = await chromium.launch({
      headless: false,
      args: ['--no-first-run', '--disable-blink-features=AutomationControlled'],
    });
    const ctx = await headedBrowser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();

    try {
      await this.navigateToForm(page, targetUrl);
      if (listing) {
        await this.fillApplicationForm(page, profile, listing, absoluteResumePath, resumeReady, primaryResume).catch((err) => {
          this.logger.warn(`openForUser pre-fill warning: ${(err as Error).message}`);
        });
      }
      // Scroll to the first empty required field or submit button so the user lands right where action is needed
      await page.evaluate(() => {
        const invalid = document.querySelector<HTMLElement>(':required:invalid, [aria-invalid="true"], [class*="error"]');
        if (invalid) {
          invalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        const btn = document.querySelector<HTMLElement>('button[type="submit"], input[type="submit"]');
        btn?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }).catch(() => {});
      await page.bringToFront().catch(() => {});
      this.logger.log(`Opened pre-filled form in visible browser for ${matchCtx.companyName} / ${matchCtx.jobTitle} [${profileLabel}]`);
    } catch (err) {
      this.logger.warn(`openForUser navigation warning: ${(err as Error).message}`);
    }

    // Intentionally leave headedBrowser open so the user can complete the CAPTCHA / missing fields and click Submit.
    return { opened: true, url: page.url() || targetUrl, profileLabel };
  }

  async startDryRun(input: StartDryRunInput): Promise<PilotRun> {
    const listing = this.scoutService.getJobById(input.jobListingId);
    const matchCtx: ResumeMatchContext = {
      jobTitle: listing.jobTitle,
      departmentName: listing.departmentName,
      descriptionText: listing.descriptionText,
      companyName: listing.companyName,
    };
    const { profile, profileLabel } = this.resolveActiveProfile(
      input.candidateProfileId,
      matchCtx,
      input.applyProfileId,
      input.profileLabel,
    );
    const { absoluteResumePath, resumeReady, primaryResume } = this.resolveResume(profile.candidateProfileId, matchCtx);

    const applyUrl = listing.applyUrl;
    const pilotRunId = generatePilotRunId();
    const startedAtUtc = new Date();

    const run: PilotRun = {
      pilotRunId,
      candidateProfileId: input.candidateProfileId,
      applyProfileId: profile.candidateProfileId,
      profileLabel,
      jobListingId: input.jobListingId,
      companyName: listing.companyName,
      jobTitle: listing.jobTitle,
      applyUrl,
      mode: PilotMode.DryRun,
      status: PilotRunStatus.Running,
      fieldsDetected: [],
      fieldsFilled: 0,
      fieldsUnanswered: [],
      ledgerEntryId: null,
      screenshotPath: null,
      startedAtUtc,
      completedAtUtc: null,
      durationMs: null,
      errorMessage: null,
    };
    this.pilotRepository.saveRun(run);
    this.logger.log(`Dry-run ${pilotRunId} started → ${applyUrl}`);

    const page = await this.openPage();
    try {
      await page.setViewportSize({ width: 1280, height: 900 });
      await this.navigateToForm(page, applyUrl);

      const { mappedFields, filledFields, unansweredFields } = await this.fillApplicationForm(
        page,
        profile,
        listing,
        absoluteResumePath,
        resumeReady,
        primaryResume,
      );

      const screenshotPath = join(PILOT_CONFIG.screenshotsDir, PILOT_CONFIG.screenshotFileName);
      await this.captureScreenshot(page, screenshotPath);

      const completedAtUtc = new Date();
      const finalRun: PilotRun = {
        ...run,
        status: PilotRunStatus.Completed,
        fieldsDetected: mappedFields,
        fieldsFilled: filledFields.length,
        fieldsUnanswered: unansweredFields,
        screenshotPath,
        completedAtUtc,
        durationMs: completedAtUtc.getTime() - startedAtUtc.getTime(),
      };
      this.pilotRepository.saveRun(finalRun);
      this.logger.log(
        `Dry-run ${pilotRunId} completed — detected: ${mappedFields.length}, filled: ${filledFields.length}, unanswered: ${unansweredFields.length}`,
      );
      return finalRun;
    } catch (err) {
      return this.failRun(run, err as Error, startedAtUtc);
    } finally {
      await page.close();
    }
  }

  async startLiveRun(input: StartLiveRunInput): Promise<PilotRun> {
    const listing = this.scoutService.getJobById(input.jobListingId);
    // Duplicate guard — check by jobListingId AND applyUrl (boards refresh changes IDs).
    // Allow genuinely in-progress / explicitly-retried rows through (Queued/Applying/
    // NeedsReview); only a job in a settled stage (Submitted, Rejected, Ineligible, …)
    // blocks a fresh run. createEntry() then reuses the existing row for a retry.
    const RETRYABLE_STAGES = [
      ApplicationLifecycleStage.Queued,
      ApplicationLifecycleStage.Applying,
      ApplicationLifecycleStage.NeedsReview,
      ApplicationLifecycleStage.SubmissionUnknown,
    ];
    if (this.ledgerService.hasApplied(input.candidateProfileId, input.jobListingId, listing.applyUrl, RETRYABLE_STAGES)) {
      throw new ConflictException(
        `Already applied for profile ${input.candidateProfileId} + job ${input.jobListingId}`,
      );
    }
    const matchCtx: ResumeMatchContext = {
      jobTitle: listing.jobTitle,
      departmentName: listing.departmentName,
      descriptionText: listing.descriptionText,
      companyName: listing.companyName,
    };
    const { profile, profileLabel } = this.resolveActiveProfile(
      input.candidateProfileId,
      matchCtx,
      input.applyProfileId,
      input.profileLabel,
    );
    const { absoluteResumePath, resumeReady, primaryResume } = this.resolveResume(profile.candidateProfileId, matchCtx);

    const applyUrl = listing.applyUrl;
    const pilotRunId = generatePilotRunId();
    const startedAtUtc = new Date();

    // Create Ledger entry immediately on the canonical profile ID so dedup & company caps stay unified
    const ledgerEntry = this.ledgerService.createEntry({
      candidateProfileId: input.candidateProfileId,
      jobListingId: input.jobListingId,
      companyName: listing.companyName,
      jobTitle: listing.jobTitle,
      applyUrl,
      pilotRunId,
      profileLabel,
      applyProfileId: profile.candidateProfileId,
    });

    const run: PilotRun = {
      pilotRunId,
      candidateProfileId: input.candidateProfileId,
      applyProfileId: profile.candidateProfileId,
      profileLabel,
      jobListingId: input.jobListingId,
      companyName: listing.companyName,
      jobTitle: listing.jobTitle,
      applyUrl,
      mode: PilotMode.Live,
      status: PilotRunStatus.Running,
      fieldsDetected: [],
      fieldsFilled: 0,
      fieldsUnanswered: [],
      ledgerEntryId: ledgerEntry.applicationTrackerEntryId,
      screenshotPath: null,
      startedAtUtc,
      completedAtUtc: null,
      durationMs: null,
      errorMessage: null,
    };
    this.pilotRepository.saveRun(run);
    this.logger.log(`Live-run ${pilotRunId} started → ${applyUrl}`);

    const page = await this.openPage();
    try {
      await page.setViewportSize({ width: 1280, height: 900 });
      await this.navigateToForm(page, applyUrl);

      const { mappedFields, filledFields, unansweredFields } = await this.fillApplicationForm(
        page,
        profile,
        listing,
        absoluteResumePath,
        resumeReady,
        primaryResume,
      );

      // Submit the form
      this.logger.log(`Live-run ${pilotRunId} — looking for submit button`);

      // Prefer type=submit; fall back to button text
      let submitBtn = page.locator('button[type="submit"], input[type="submit"]').first();
      let submitVisible = await submitBtn.isVisible({ timeout: 3000 }).catch(() => false);
      if (!submitVisible) {
        submitBtn = page
          .locator('button')
          .filter({ hasText: /submit|apply now|complete application|send application/i })
          .first();
        submitVisible = await submitBtn.isVisible({ timeout: 3000 }).catch(() => false);
      }

      let submitted = false;
      if (submitVisible) {
        // CareerOS approach: just click Submit and detect outcome from confirmation/error.
        // Pre-checking :required:invalid was too conservative — it blocked forms where
        // React-driven inputs report invalid even though the ATS accepts them.
        // Post-fill sweep: fill any remaining required text/tel/email inputs that are still empty.
        // These are inputs the scanner missed (no label association, dynamically added after
        // city selection, etc.). We fill them with profile data by context-matching.
        await page.evaluate(({ profileState, profileCity, profileCountry }: { profileState: string; profileCity: string; profileCountry: string }) => {
          const empties = Array.from(document.querySelectorAll(':required:invalid')) as HTMLInputElement[];
          for (const el of empties) {
            if (el.value !== '') continue; // already has a value
            const type = el.type || '';
            if (!['text', 'tel', 'email', 'url', ''].includes(type)) continue;
            const ctx = (el.placeholder + ' ' + (el.getAttribute('aria-label') || '') + ' ' +
              (el.closest('label')?.textContent || '') + ' ' +
              (el.id || '') + ' ' + (el.name || '')).toLowerCase();
            let fill = '';
            if (/state|province|region/.test(ctx)) fill = profileState;
            else if (/city/.test(ctx)) fill = profileCity;
            else if (/country/.test(ctx)) fill = profileCountry;
            if (!fill) continue;
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            if (setter) setter.call(el, fill);
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            el.dispatchEvent(new Event('blur', { bubbles: true }));
          }
        }, {
          profileState: profile.locationStateOrRegion ?? 'WA',
          profileCity: profile.locationCity ?? 'Redmond',
          profileCountry: 'United States',
        }).catch(() => {});

        const preSubmitDetails = await page.evaluate(() => {
          const els = Array.from(document.querySelectorAll(':required:invalid'));
          return {
            count: els.length,
            ids: els.map((e) => {
              const el = e as HTMLInputElement;
              const id = el.id || el.name;
              const ph = el.placeholder || '';
              const val = (el.value || '').slice(0, 30);
              // Extended context: look broadly for any text near this element
              const parent3 = el.parentElement?.parentElement?.parentElement;
              const nearText = (parent3?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
              const lbl = el.closest('[class*="field"], [class*="Field"], [data-field]')
                ?.querySelector('label')?.textContent?.trim().slice(0, 40) ?? '';
              const outer = el.outerHTML.slice(0, 200);
              return `[${id || 'noId'}/${el.type}] ph="${ph}" val="${val}" lbl="${lbl}" near="${nearText}" html="${outer}"`;
            }).slice(0, 5),
          };
        }).catch(() => ({ count: 0, ids: [] as string[] }));
        const unansweredRequired = unansweredFields.filter((f) => f.required);
        this.logger.log(
          `Live-run ${pilotRunId} — pre-submit: ${preSubmitDetails.count} :required:invalid [${preSubmitDetails.ids.join(', ')}], unanswered required: [${unansweredRequired.map((f) => f.fieldLabel).join(', ')}]`,
        );

        if (true) { // always attempt submit (let ATS validation decide) — CareerOS pattern
          this.ledgerService.updateStage(ledgerEntry.applicationTrackerEntryId, {
            newLifecycleStage: ApplicationLifecycleStage.Applying,
            note: `Submit click imminent — Pilot run ${pilotRunId}`,
          });

          await submitBtn.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
          this.logger.log(`Live-run ${pilotRunId} — clicking submit (all required fields filled)`);
          const urlBeforeSubmit = page.url();
          // Record submit attempt BEFORE clicking — CareerOS pattern: if crash
          // happens after this point we treat it as SUBMISSION_UNKNOWN not FAILED
          const submitAttemptedAt = new Date().toISOString();
          await submitBtn.click({ timeout: 10000 });

          // ── Greenhouse email verification step ─────────────────────────────
          // Greenhouse sends an 8-character security code to the candidate's email
          // after the submit click. If a code-entry modal appears, fetch the code
          // from Gmail via IMAP and auto-fill it to complete the submission.
          const verificationHandled = await this.greenhouseVerificationService.handleVerificationFlow(
            page,
            listing.companyName,
            profile.emailAddress ?? '',
          ).catch((err) => {
            this.logger.warn(`Verification service error: ${(err as Error).message}`);
            return false;
          });
          if (verificationHandled) {
            this.logger.log(`Live-run ${pilotRunId} — verification code flow completed for ${listing.companyName}`);
          }

          // Poll up to 60s for confirmation (Greenhouse React SPA needs more time).
          // Greenhouse's new form at job-boards.greenhouse.io shows inline thank-you after AJAX submit.
          const confirmationSelectors =
            '[data-qa="application-success"], .ApplicationConfirmation, ' +
            '[class*="confirmation" i], [class*="thankYou" i], [class*="thank-you" i], ' +
            '[class*="successMessage" i], [data-testid*="confirmation" i], ' +
            '[class*="ThankYou"], [class*="success-message"], h1:has-text("Thank"), ' +
            '[class*="submitted"], [class*="Submitted"]';
          const confirmedByElement = await Promise.race([
            page.waitForSelector(confirmationSelectors, { timeout: 60000 }).then(() => true),
            page.waitForURL((url) => /confirmation|thank|submitted|success|applied/i.test(url.toString()) && url.toString() !== urlBeforeSubmit, { timeout: 60000 }).then(() => true),
          ]).catch(() => false);

          await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
          await page.waitForTimeout(3000); // extra wait for Greenhouse React SPA re-render

          // ── Multi-signal confirmation (CareerOS approach) ──────────────────────
          const currentUrl = page.url();
          // URL must BOTH change AND contain a confirmation keyword — avoiding false
          // positives from any URL change (e.g. inline error state navigation)
          const urlConfirmed = currentUrl !== urlBeforeSubmit &&
            /confirmation|thank|submitted|success|applied|complete/i.test(currentUrl);

          // Check main page text AND all accessible iframes (Greenhouse embeds form in iframe on company pages)
          let allPageText = await page.evaluate(() => (document.body as HTMLElement).innerText ?? '').catch(() => '');
          for (const frame of page.frames()) {
            if (frame === page.mainFrame()) continue;
            const fUrl = frame.url();
            if (!fUrl || fUrl === 'about:blank') continue;
            try {
              const fText = await frame.innerText('body').catch(() => '');
              if (fText) allPageText += ' ' + fText;
            } catch { /* frame detached or inaccessible */ }
          }
          const pageText = allPageText;
          const textConfirmed =
            /thank you for applying|application.*received|application.*submitted|we.*received|successfully submitted|your application has been|you.ve applied|you have applied|congrats|thanks for (applying|your application)|application complete|we.ll be in touch|thanks for applying|thank you for your application|your application is (being|under)|application is complete|we.ve received your application|we.ll review your application|we will review your application|application has been submitted|your submission|submission received|we.ve got your application|great.*we.ve received|thank you.*applying|thanks.*interest|we look forward to reviewing|you.ve successfully applied|successfully applied|applied successfully|application was submitted|you.ve submitted|you have submitted|thanks for submitting|you applied|\bapplied!\b|your application is in/i.test(
              pageText,
            );

          // Broad error detection: native + ATS custom validation
          // Greenhouse/Ashby use custom CSS error classes, not just :required:invalid
          const { nativeInvalid, customErrors } = await page.evaluate(() => {
            // For checkbox groups (same name): if at least one is checked, the group is satisfied.
            // Native :required:invalid still fires on unchecked siblings — ignore those.
            const satisfiedCheckboxNames = new Set<string>();
            document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked').forEach((cb) => {
              if (cb.name) satisfiedCheckboxNames.add(cb.name);
            });
            const allInvalid = Array.from(document.querySelectorAll(':required:invalid')) as HTMLInputElement[];
            const nativeInvalid = allInvalid.filter((el) => {
              // Exclude checkboxes in satisfied groups
              if (el.type === 'checkbox' && el.name && satisfiedCheckboxNames.has(el.name)) return false;
              // Exclude file inputs — they report invalid even when a file was uploaded via setInputFiles,
              // because the browser security model blocks reading the value externally after page navigation.
              if (el.type === 'file') return false;
              return true;
            }).length;
            // Custom error indicators used by Greenhouse, Ashby, Lever
            const customErrors = document.querySelectorAll([
              '.error-message:not(:empty)',
              '.field-error:not(:empty)',
              '[class*="errorMessage"]:not(:empty)',
              '[class*="fieldError"]:not(:empty)',
              '.text-red-600:not(:empty)', // Tailwind error text (Ashby)
              '[data-error]:not([data-error=""])',
              '.invalid-feedback:not(:empty)',
            ].join(',')).length;
            return { nativeInvalid, customErrors };
          }).catch(() => ({ nativeInvalid: 0, customErrors: 0 }));
          const invalidCount = nativeInvalid;
          const ashbyMissingMatches = Array.from(
            pageText.matchAll(/missing entry for required field:\s*([^\n.?!]+)/gi),
          ).map((m) => m[1].trim());
          const hasTextFormError =
            /your form needs corrections|missing entry for required field|please fix the (?:errors|following)|please complete all required|please fill in all required/i.test(
              pageText,
            );
          const hasFormError = nativeInvalid > 0 || customErrors > 0 || hasTextFormError;

          // Detect an actually VISIBLE CAPTCHA / challenge widget (ignore invisible background reCAPTCHA anchors)
          const hasVisibleCaptcha = await page.evaluate(() => {
            const iframes = Array.from(
              document.querySelectorAll<HTMLIFrameElement>(
                'iframe[src*="recaptcha"][src*="bframe"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], iframe[title*="captcha" i], iframe[title*="recaptcha challenge" i]',
              ),
            );
            const anyVisibleFrame = iframes.some((f) => {
              const r = f.getBoundingClientRect();
              const style = window.getComputedStyle(f);
              return r.width > 120 && r.height > 80 && style.visibility !== 'hidden' && style.display !== 'none' && parseFloat(style.opacity || '1') > 0.1;
            });
            if (anyVisibleFrame) return true;
            const body = (document.body?.innerText ?? '').toLowerCase();
            return /verify you are human|complete the captcha|select all images with|i am not a robot/.test(body);
          }).catch(() => false);

          // submitGone alone is NOT sufficient — Ashby hides the button on error too,
          // and Ashby uses plain <button>Submit Application</button> without type="submit".
          const submitBtnLocator = page.locator(
            'button[type="submit"], input[type="submit"], button:has-text("Submit Application"), button:has-text("Submit application")',
          ).first();
          const submitGoneNoError = !hasFormError && !hasVisibleCaptcha && await submitBtnLocator
            .isVisible({ timeout: 1500 })
            .then((v) => !v)
            .catch(() => false);
          submitted = (urlConfirmed || textConfirmed || confirmedByElement || submitGoneNoError) && !hasFormError && !hasVisibleCaptcha;
          this.logger.log(
            `Live-run ${pilotRunId} — signals: url=${urlConfirmed} text=${textConfirmed} element=${confirmedByElement} invalid=${invalidCount} customErrors=${customErrors} textErr=${hasTextFormError} captcha=${hasVisibleCaptcha} → submitted=${submitted}`,
          );

          if (!submitted) {
            const allMissingText = [
              ...ashbyMissingMatches,
              ...preSubmitDetails.ids,
              ...unansweredRequired.map((f) => f.fieldLabel),
            ].join(' | ');
            const isClearanceBlock = /government clearance|security clearance|active secret|dod.*clearance|requires u\.?s\.?\s*citizenship|ts\/sci|itar/i.test(allMissingText);

            if (isClearanceBlock) {
              this.ledgerService.updateStage(ledgerEntry.applicationTrackerEntryId, {
                newLifecycleStage: ApplicationLifecycleStage.Ineligible,
                note: `Skipped — requires U.S. citizenship / security clearance`,
              });
            } else if (hasVisibleCaptcha) {
              this.ledgerService.updateStage(ledgerEntry.applicationTrackerEntryId, {
                newLifecycleStage: ApplicationLifecycleStage.ActionRequired,
                note: `Blocked by CAPTCHA — click "Open Filled Form" to verify & submit`,
              });
            } else if (hasFormError) {
              const summary = ashbyMissingMatches.length > 0
                ? `Missing: ${ashbyMissingMatches.slice(0, 3).join(', ')}`
                : `${Math.max(invalidCount, customErrors, 1)} required field(s) need input`;
              this.ledgerService.updateStage(ledgerEntry.applicationTrackerEntryId, {
                newLifecycleStage: ApplicationLifecycleStage.NeedsReview,
                note: summary,
              });
            } else {
              // Click was issued with no error and no confirmation — may or may not have gone through
              this.ledgerService.updateStage(ledgerEntry.applicationTrackerEntryId, {
                newLifecycleStage: ApplicationLifecycleStage.SubmissionUnknown,
                note: `Submit clicked at ${submitAttemptedAt} — awaiting confirmation email`,
              });
            }
          }
        }
      } else {
        this.logger.warn(`Live-run ${pilotRunId} — submit button not found`);
        this.ledgerService.updateStage(ledgerEntry.applicationTrackerEntryId, {
          newLifecycleStage: ApplicationLifecycleStage.NeedsReview,
          note: `Submit button not found — Pilot run ${pilotRunId}`,
        });
      }

      const screenshotPath = join(PILOT_CONFIG.screenshotsDir, `live_${pilotRunId}.png`);
      await this.captureScreenshot(page, screenshotPath);

      const completedAtUtc = new Date();

      if (submitted) {
        // Keep in SubmissionUnknown until EmailSyncService verifies the thank-you confirmation email.
        this.ledgerService.updateStage(ledgerEntry.applicationTrackerEntryId, {
          newLifecycleStage: ApplicationLifecycleStage.SubmissionUnknown,
          note: `Form submitted by Pilot run ${pilotRunId} — awaiting thank-you confirmation email`,
        });
        this.heraldService.dispatch({
          recipientCandidateProfileId: input.candidateProfileId,
          notificationChannel: NotificationChannel.Console,
          notificationEventType: NotificationEventType.ApplicationSubmitted,
          subjectLine: `Form submitted (awaiting email): ${listing.companyName} — ${listing.jobTitle}`,
          bodyText: `Pilot submitted the form; awaiting thank-you confirmation email.\nCompany: ${listing.companyName}\nRole: ${listing.jobTitle}\nLedger: ${ledgerEntry.applicationTrackerEntryId}`,
        });
      }

      const finalRun: PilotRun = {
        ...run,
        status: PilotRunStatus.Completed,
        fieldsDetected: mappedFields,
        fieldsFilled: filledFields.length,
        fieldsUnanswered: unansweredFields,
        screenshotPath,
        completedAtUtc,
        durationMs: completedAtUtc.getTime() - startedAtUtc.getTime(),
      };
      this.pilotRepository.saveRun(finalRun);
      this.logger.log(
        `Live-run ${pilotRunId} ${submitted ? 'submitted ✓' : 'completed (unconfirmed)'} — filled: ${filledFields.length}, unanswered: ${unansweredFields.length}`,
      );
      return finalRun;
    } catch (err) {
      const errMsg = (err as Error).message ?? '';
      if (errMsg.startsWith('LISTING_CLOSED:')) {
        // Job listing is closed/404 — mark Ineligible and complete cleanly (don't retry)
        this.ledgerService.updateStage(ledgerEntry.applicationTrackerEntryId, {
          newLifecycleStage: ApplicationLifecycleStage.Ineligible,
          note: errMsg,
        });
        const completedAtUtc = new Date();
        const closedRun: PilotRun = {
          ...run,
          status: PilotRunStatus.Completed,
          completedAtUtc,
          durationMs: completedAtUtc.getTime() - startedAtUtc.getTime(),
          errorMessage: errMsg,
        };
        this.pilotRepository.saveRun(closedRun);
        this.logger.warn(`Live-run ${pilotRunId} — listing closed/404, marked Ineligible`);
        return closedRun;
      }
      return this.failRun(run, err as Error, startedAtUtc);
    } finally {
      await page.close();
    }
  }

  listRuns(): PilotRun[] {
    return this.pilotRepository.findAllRuns();
  }

  getRunById(pilotRunId: string): PilotRun {
    const run = this.pilotRepository.findRunById(pilotRunId);
    if (!run) throw new NotFoundException(`PilotRun ${pilotRunId} not found`);
    return run;
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  /**
   * Many company career pages link to their Greenhouse board with ?gh_jid=<id>.
   * Those pages sit behind Cloudflare AND embed the form in an iframe, so our
   * label scanner finds 0 fields. Transform to the direct Greenhouse form URL.
   * Example: coinbase.com/careers/positions/123?gh_jid=123
   *       → boards.greenhouse.io/coinbase/jobs/123
   */
  private transformApplyUrl(url: string): string {
    try {
      const u = new URL(url);
      // Jobvite job description pages live at /job/{id}; the application form is at /job/{id}/apply
      if (u.hostname.includes('jobvite.com') && /\/job\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)) {
        const direct = `${u.origin}${u.pathname.replace(/\/+$/, '')}/apply`;
        this.logger.log(`URL transform (jobvite→apply): ${url} → ${direct}`);
        return direct;
      }

      const ghJid = u.searchParams.get('gh_jid');
      if (!ghJid) return url;

      // boards.greenhouse.io is the old Greenhouse UI; job-boards.greenhouse.io is the new
      // server-rendered version that has the form inline (no "Apply" button click needed).
      // Transform to job-boards.greenhouse.io so our label scanner finds fields directly.
      if (u.hostname === 'boards.greenhouse.io') {
        const path = u.pathname.replace(/\/+$/, '');
        const newUrl = `https://job-boards.greenhouse.io${path}`;
        this.logger.log(`URL transform (boards→job-boards): ${url} → ${newUrl}`);
        return newUrl;
      }

      // CareerPuck wraps Greenhouse — extract company from path e.g. /job-board/lyft/job/123
      if (u.hostname.includes('careerpuck.com')) {
        const cpMatch = u.pathname.match(/\/job-board\/([^/]+)\//);
        if (cpMatch) {
          const direct = `https://job-boards.greenhouse.io/${cpMatch[1]}/jobs/${ghJid}`;
          this.logger.log(`URL transform (careerpuck→job-boards): ${url} → ${direct}`);
          return direct;
        }
        return url;
      }

      // Slug overrides for domains whose subdomain-2 doesn't match the Greenhouse slug
      const SLUG_OVERRIDES: Record<string, string> = {
        pinterestcareers: 'pinterest',
      };

      // For company-hosted Greenhouse pages (jobs.dropbox.com, careers.airbnb.com, etc.)
      // extract the company slug and go directly to job-boards.greenhouse.io (new inline-form UI)
      const parts = u.hostname.split('.');
      const rawSlug = parts.length >= 2 ? (parts.at(-2) ?? parts[0]) : parts[0];
      const slug = SLUG_OVERRIDES[rawSlug] ?? rawSlug;
      const direct = `https://job-boards.greenhouse.io/${slug}/jobs/${ghJid}`;
      this.logger.log(`URL transform: ${url} → ${direct}`);
      return direct;
    } catch { /* malformed URL — use as-is */ }
    return url;
  }

  private resolveResume(candidateProfileId: string, job?: ResumeMatchContext) {
    const resumeFiles = this.personaService.getResumeFiles(candidateProfileId);
    const selection = selectBestResumeForJob(resumeFiles, job);
    const primaryResume = selection.resume;

    // Try multiple candidate paths — cwd() varies depending on how the server was started
    const candidates: (string | null)[] = primaryResume ? [
      join(process.cwd(), primaryResume.filePath),         // cwd = project root
      join(process.cwd(), '..', primaryResume.filePath),   // cwd = backend/
      join(process.cwd(), '../..', primaryResume.filePath), // cwd = backend/dist/
      primaryResume.filePath,                               // absolute path as-is
    ] : [null];

    const absoluteResumePath = candidates.find((p) => p !== null && existsSync(p)) ?? null;

    if (!absoluteResumePath) {
      this.logger.warn(`Resume file not found — tried: [${candidates.filter(Boolean).join(', ')}]`);
    } else if (primaryResume) {
      this.logger.log(
        `Resume selected for ${job?.companyName ?? 'candidate'} / ${job?.jobTitle ?? 'default'}: ${primaryResume.label} [aiAzure=${selection.aiAzureScore}, awsBackend=${selection.awsBackendScore}, reason=${selection.reason}]`,
      );
    }
    const resumeReady = absoluteResumePath !== null && existsSync(absoluteResumePath);
    return { absoluteResumePath, resumeReady, primaryResume };
  }

  private async isCloudflareChallenge(page: Page): Promise<boolean> {
    const title = await page.title().catch(() => '');
    const url = page.url();
    return (
      /just a moment|security check|performing security/i.test(title) ||
      /challenges\.cloudflare\.com/i.test(url)
    );
  }

  private async navigateToForm(page: Page, applyUrl: string): Promise<void> {
    const resolvedUrl = this.transformApplyUrl(applyUrl);
    await page.goto(resolvedUrl, {
      waitUntil: 'domcontentloaded',
      timeout: PILOT_CONFIG.pageLoadTimeoutMs,
    });

    // Give Cloudflare 5-second auto-challenges time to resolve
    if (await this.isCloudflareChallenge(page)) {
      this.logger.warn(`Cloudflare challenge on ${applyUrl} — waiting 10s for auto-resolve`);
      await page.waitForTimeout(10000);
      if (await this.isCloudflareChallenge(page)) {
        throw new Error('Cloudflare bot protection — apply manually via Autofill');
      }
    }

    // Wait for the page to fully load after any challenge redirect
    await page.waitForLoadState('load', { timeout: PILOT_CONFIG.pageLoadTimeoutMs }).catch(() => {});

    // Dismiss cookie consent modals before scanning the form.
    // Using direct JS click (via evaluate) bypasses overlay/visibility issues.
    await page.waitForTimeout(1500);
    const cookieDismissed = await page.evaluate(() => {
      const candidates = [
        document.getElementById('onetrust-accept-btn-handler'),
        document.querySelector('[class*="onetrust"] button[class*="accept"]'),
        document.querySelector('button[id*="accept"]'),
        ...(Array.from(document.querySelectorAll('button')) as HTMLButtonElement[]).filter((b) =>
          /^(accept all|accept all cookies|allow all|save & accept|i accept|agree)$/i.test(b.innerText.trim()),
        ),
      ].filter(Boolean) as HTMLElement[];
      if (candidates[0]) {
        candidates[0].click();
        return candidates[0].id || candidates[0].className || 'button';
      }
      return null;
    }).catch(() => null);
    if (cookieDismissed) {
      this.logger.log(`Cookie consent dismissed via JS (${cookieDismissed})`);
      await page.waitForTimeout(1000);
    }

    // Detect closed/404 pages early so we don't waste time scanning them
    const pageText404 = await page
      .evaluate(() => (document.body as HTMLElement).innerText ?? '')
      .catch(() => '');
    if (
      /page not found|can't find that page|job board.*no longer active|this job.*no longer|position.*filled|no longer accepting|this listing.*closed/i.test(
        pageText404,
      )
    ) {
      throw new Error(`LISTING_CLOSED: ${applyUrl} — page reports closed/not-found`);
    }

    const applyButton = page
      .locator(
        'button#st-apply, a#st-apply, a.jv-button-apply, a[href*="/apply"], a, button',
      )
      .filter({ hasText: /apply for this job|apply now|apply to this|i['’]m interested|^apply$/i })
      .first();
    const applyButtonVisible = await applyButton.isVisible({ timeout: 2000 }).catch(() => false);
    if (applyButtonVisible) {
      this.logger.log(`Apply button found — clicking`);
      const urlBefore = page.url();
      await applyButton.click();
      // Wait for either a URL change (button navigates) or first form input to appear
      await Promise.race([
        page.waitForURL((u) => u.toString() !== urlBefore, { timeout: 5000 }),
        page.waitForSelector('input[type="text"], textarea, input[type="email"]', { timeout: 5000 }),
      ]).catch(() => {});
      await page.waitForTimeout(1500);
    }

    await page
      .waitForSelector('input[type="text"], textarea, input[type="email"]', {
        timeout: PILOT_CONFIG.pageLoadTimeoutMs,
      })
      .catch(() => {
        this.logger.warn(`No form inputs found on ${applyUrl}`);
      });

    // CareerPuck wraps Greenhouse in an iframe — if we ended up back on CareerPuck
    // with no form, the form is in a cross-origin iframe we can't automate.
    // Mark as unapplyable rather than wasting a full form-fill attempt.
    if (page.url().includes('careerpuck.com')) {
      throw new Error(`LISTING_CLOSED: ${applyUrl} — CareerPuck iframe form cannot be automated directly`);
    }

    // Some companies (e.g. Brex, Coinbase) configure job-boards.greenhouse.io to redirect to
    // their own career page. That page embeds the form in a cross-origin iframe AND shows a
    // cookie-consent modal. boards.greenhouse.io also redirects for these companies.
    // Fix: use the embedded form URL (boards.greenhouse.io/embed/job_app) which is served
    // directly by Greenhouse — no company redirect, no cookie banner.
    {
      const currentUrl = page.url();
      const isOnGreenhouseDomain = /greenhouse\.io|lever\.co|ashbyhq\.com/.test(currentUrl);
      if (!isOnGreenhouseDomain) {
        // Extract gh_jid from original applyUrl
        const ghJidMatch = applyUrl.match(/gh_jid=(\d+)/);
        const curJidMatch = currentUrl.match(/gh_jid=(\d+)/);
        const ghJid = ghJidMatch?.[1] ?? curJidMatch?.[1];
        if (ghJid) {
          let slug: string | null = null;
          try {
            const u = new URL(applyUrl);
            if (u.hostname.includes('greenhouse.io')) {
              const parts = u.pathname.split('/');
              slug = parts[1] ?? null;
            } else {
              const hp = u.hostname.split('.');
              const rawSlug = hp.length >= 2 ? (hp.at(-2) ?? hp[0]) : hp[0];
              const SLUG_OVERRIDES: Record<string, string> = { pinterestcareers: 'pinterest' };
              slug = SLUG_OVERRIDES[rawSlug] ?? rawSlug;
            }
          } catch { /* ignore */ }
          if (slug) {
            // Use embedded form URL — bypasses company redirect and cookie banners
            const fallbackUrl = `https://boards.greenhouse.io/embed/job_app?for=${slug}&token=${ghJid}`;
            this.logger.log(`Greenhouse embed fallback: ${currentUrl} → ${fallbackUrl}`);
            await page.goto(fallbackUrl, { waitUntil: 'domcontentloaded', timeout: PILOT_CONFIG.pageLoadTimeoutMs });
            await page.waitForTimeout(1500);
            // Dismiss any residual cookie banners from the new page
            await page.evaluate(() => {
              const candidates = [
                document.getElementById('onetrust-accept-btn-handler'),
                document.querySelector('[class*="onetrust"] button[class*="accept"]'),
                document.querySelector('button[id*="accept"]'),
                ...(Array.from(document.querySelectorAll('button')) as HTMLButtonElement[]).filter((b) =>
                  /^(accept all|accept all cookies|allow all|save & accept|i accept|agree)$/i.test(b.innerText.trim()),
                ),
              ].filter(Boolean) as HTMLElement[];
              if (candidates[0]) { candidates[0].click(); return true; }
              return false;
            }).catch(() => null);
            await page.waitForSelector('input[type="text"], textarea, input[type="email"]', { timeout: 10000 }).catch(() => {});
          }
        }
      }
    }

    // Scroll to trigger lazy-rendered sections (EEO, screening questions)
    for (let i = 1; i <= 4; i++) {
      await page.evaluate(
        (pct: number) => window.scrollTo(0, document.body.scrollHeight * pct),
        i / 4,
      );
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(800);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
  }

  private buildProfileSummary(candidateProfileId: string): string {
    const profile = this.personaService.getProfileById(candidateProfileId);
    const workExp = this.personaService.getWorkExperiences(candidateProfileId);
    const education = this.personaService.getEducationEntries(candidateProfileId);
    const skills = this.personaService.getSkillEntries(candidateProfileId);
    const projects = this.personaService.getProjectEntries(candidateProfileId);

    const lines: string[] = [];

    lines.push(`Name: ${profile.firstName} ${profile.lastName}`);
    if (profile.professionalSummary) lines.push(`Summary: ${profile.professionalSummary}`);
    lines.push(`Location: ${profile.locationCity ?? ''}, ${profile.locationStateOrRegion ?? ''}, ${profile.locationCountryCode}`);
    if (profile.linkedInProfileUrl) lines.push(`LinkedIn: ${profile.linkedInProfileUrl}`);
    if (profile.githubProfileUrl) lines.push(`GitHub: ${profile.githubProfileUrl}`);
    if (profile.personalWebsiteUrl) lines.push(`Portfolio: ${profile.personalWebsiteUrl}`);

    lines.push('\nResume Work Experience:');
    for (const job of workExp) {
      const period = job.isCurrent
        ? `${job.startDateMonthYear} – Present`
        : `${job.startDateMonthYear} – ${job.endDateMonthYear ?? ''}`;
      const loc = [job.locationCity, job.locationCountryCode].filter(Boolean).join(', ');
      const bullets = job.responsibilitiesAndAchievements.join(' ');
      lines.push(`  - ${job.jobTitle} @ ${job.companyName}${loc ? `, ${loc}` : ''} (${period}): ${bullets}`);
    }

    lines.push('\nEducation:');
    for (const edu of education) {
      const gpa = edu.gpaScore ? `, GPA: ${edu.gpaScore} / 4.0` : '';
      lines.push(`  - ${edu.degreeTitle} in ${edu.fieldOfStudy} @ ${edu.institutionName} (${edu.startYear ?? ''} – ${edu.graduationYear ?? ''}${gpa})`);
    }

    lines.push('\nKey Projects:');
    for (const proj of projects) {
      const tech = proj.technologiesUsed?.length ? ` [${proj.technologiesUsed.join(', ')}]` : '';
      lines.push(`  - ${proj.projectName}${tech}: ${proj.projectDescription}`);
    }

    const skillNames = skills.map((s) => s.skillName).join(', ');
    if (skillNames) {
      lines.push(`\nSkills: ${skillNames}`);
    }

    lines.push('\nStanding Candidate Facts & Preferences:');
    if (profile.profileTrack === 'NewGrad') {
      lines.push('  - Active profile: NewGrad (~1 year of experience: Microsoft Oct 2025 – Present; MS May 2025). Do NOT cite older roles or 3 years of experience.');
    } else if (profile.yearsOfExperience) {
      lines.push(`  - Active profile: ${profile.profileTrack ?? 'SDE'} (${profile.yearsOfExperience} years of experience).`);
    }
    lines.push('  - US work authorized: Yes (F-1 STEM OPT, valid through 2028); Requires sponsorship now: No; Requires sponsorship now or in the future (H-1B): Yes');
    lines.push('  - Open to relocation anywhere in US & hybrid/on-site work: Yes');
    lines.push('  - Notice period / availability: 2 weeks (or immediate)');
    lines.push('  - Total software engineering experience: 3 years (1 year at current employer Microsoft)');
    lines.push('  - Highest degree completed: Master\'s (May 2025, not currently enrolled as a student)');
    lines.push('  - Demographics / EEO: Gender = Male, Pronouns = He/Him, Race = Asian, LGBT2QIA+ = No, Veteran = I am not a protected veteran, Disability = No, I do not have a disability');

    const globalAnswers = this.recallService.listAnswers().filter((a) => a.companyName === null);
    if (globalAnswers.length) {
      lines.push('\nSaved Screening Answers:');
      for (const a of globalAnswers.slice(0, 30)) {
        lines.push(`  - ${a.questionLabel}: ${a.answerText}`);
      }
    }

    return lines.join('\n');
  }

  private async fillApplicationForm(
    page: Page,
    profile: ReturnType<PersonaService['getProfileById']>,
    listing: ReturnType<ScoutService['getJobById']>,
    absoluteResumePath: string | null,
    resumeReady: boolean,
    primaryResume: ReturnType<PersonaService['getResumeFiles']>[number] | null,
  ): Promise<FillResult> {
    // ATS detection + known-selector pre-fill (Greenhouse/Lever/Ashby)
    const pageUrl = page.url();
    const ats = this.detectAts(pageUrl);
    this.logger.log(`ATS: ${ats} — ${pageUrl}`);

    // Upload resume UNCONDITIONALLY before ATS pre-fill.
    // Hidden file inputs (Greenhouse drag-drop, Ashby) pass setInputFiles fine without
    // visibility. If we miss it here, the resume field stays empty and submission fails.
    let uploadedEarlyResume = false;
    if (resumeReady && absoluteResumePath) {
      const fileInputs = await page.locator('input[type="file"]').all();
      for (const fi of fileInputs) {
        try {
          await fi.setInputFiles(absoluteResumePath, { noWaitAfter: true });
          this.logger.log(`Resume uploaded to file input (early pass)`);
          uploadedEarlyResume = true;
          break; // only upload to the first file input (resume field)
        } catch { /* try next */ }
      }
      if (uploadedEarlyResume && ats === 'ashby') {
        await page.waitForTimeout(2500);
      }
    }

    await this.atsPreFill(page, ats, profile, absoluteResumePath, resumeReady, uploadedEarlyResume);

    // Close IntlTelInput country dropdown if it opened during pre-fill.
    // The flag button is the toggle — clicking it closes the dropdown.
    // IntlTelInput items have role="option", which poisons all subsequent combobox queries.
    await page.evaluate(() => {
      const list = document.querySelector('.iti__country-list, #iti-0__country-listbox, [id*="__country-listbox"]') as HTMLElement | null;
      if (list && list.offsetHeight > 0) {
        // Dropdown is visible — click the flag button to toggle it closed
        const flag = document.querySelector('.iti__selected-country, .iti__selected-flag') as HTMLElement | null;
        if (flag) flag.click();
      }
    }).catch(() => {});
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(600);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);

    // Field scan: label[for] (all ATS) + wrapping labels (Lever, Ashby)
    const rawFields = await page.evaluate((): RawFieldData[] => {
      const results: RawFieldData[] = [];
      const seenIds = new Set<string>();

      const sanitizeLabel = (raw?: string | null): string => {
        const lines = (raw ?? '')
          .split('\n')
          .map((line) => line.replace(/^[\s*✱\u2731:•-]+|[\s*✱\u2731:•-]+$/g, '').trim())
          .filter((line) => /[a-zA-Z0-9]{2,}/.test(line));
        return (lines[0] ?? '').replace(/\s+/g, ' ').trim();
      };

      const resolveFallbackLabel = (el: HTMLElement): string => {
        const labelledBy = el.getAttribute('aria-labelledby');
        if (labelledBy) {
          const joined = labelledBy
            .split(/\s+/)
            .map((id) => (document.getElementById(id) as HTMLElement | null)?.innerText ?? '')
            .join('\n');
          const cleaned = sanitizeLabel(joined);
          if (cleaned) return cleaned;
        }
        const aria = sanitizeLabel(el.getAttribute('aria-label'));
        if (aria) return aria;
        const placeholder = sanitizeLabel(el.getAttribute('placeholder'));
        if (placeholder) return placeholder;
        const rawName = (el.getAttribute('name') ?? '').replace(/[\[\]_.-]+/g, ' ').trim();
        const cleanName = sanitizeLabel(rawName);
        if (cleanName && !/^_?lnv\b/i.test(cleanName)) return cleanName;
        return '';
      };

      const extractMeta = (element: HTMLElement, ownLabel: string) => {
        const tagName = element.tagName.toLowerCase();
        const inputType = ((element as HTMLInputElement).type ?? '').toLowerCase();
        const isChoice = inputType === 'checkbox' || inputType === 'radio';
        const groupName = isChoice ? ((element as HTMLInputElement).name || null) : null;
        let groupLabel: string | null = null;
        if (isChoice) {
          const desc = sanitizeLabel(element.getAttribute('description'));
          const leverQ = element.closest('.application-question');
          const leverLbl = leverQ
            ? sanitizeLabel(
                (leverQ.querySelector('.application-label .text, .application-label') as HTMLElement | null)?.innerText,
              )
            : '';

          const ariaGroup = element.closest('fieldset, [role="radiogroup"], [role="group"]') as HTMLElement | null;
          let groupAttrLbl = '';
          if (ariaGroup) {
            const labelledBy = ariaGroup.getAttribute('aria-labelledby');
            if (labelledBy) {
              groupAttrLbl = sanitizeLabel(
                labelledBy
                  .split(/\s+/)
                  .map((id) => (document.getElementById(id) as HTMLElement | null)?.innerText ?? '')
                  .join(' '),
              );
            }
            if (!groupAttrLbl) groupAttrLbl = sanitizeLabel(ariaGroup.getAttribute('aria-label'));
            if (!groupAttrLbl) {
              groupAttrLbl = sanitizeLabel((ariaGroup.querySelector('legend') as HTMLElement | null)?.innerText);
            }
          }

          let containerLbl = '';
          let anc: HTMLElement | null = element.parentElement;
          for (let depth = 0; depth < 6 && anc && anc !== document.body && !containerLbl; depth++) {
            const candidates = Array.from(
              anc.querySelectorAll(
                '.application-label .text, .application-label, [class*="question-label"], [class*="field-label"], [class*="form-field-label"], legend, h3, h4, label, p',
              ),
            ) as HTMLElement[];
            for (const c of candidates) {
              if (c.querySelector('input, select, textarea')) continue;
              const t = sanitizeLabel(c.innerText);
              if (t && t !== ownLabel && t.length >= 4 && t.length <= 300) {
                containerLbl = t;
                break;
              }
            }
            anc = anc.parentElement;
          }

          groupLabel = desc || leverLbl || groupAttrLbl || containerLbl || null;
        }
        let options: string[] | undefined;
        if (tagName === 'select') {
          const opts = Array.from((element as HTMLSelectElement).options)
            .map((o) => o.text.trim())
            .filter((t) => t && !/^(select\.\.\.|--|choose)$/i.test(t))
            .slice(0, 25);
          if (opts.length > 0) options = opts;
        }
        return { groupName, groupLabel, options };
      };

      // Pass 1 — standard label[for] association
      document.querySelectorAll<HTMLLabelElement>('label[for]').forEach((label) => {
        const targetId = label.getAttribute('for');
        if (!targetId) return;
        const element = document.getElementById(targetId);
        if (!element) return;
        const tagName = element.tagName.toLowerCase();
        const inputType = ((element as HTMLInputElement).type ?? '').toLowerCase();
        const role = (element.getAttribute('role') ?? '').toLowerCase();
        if (inputType === 'hidden' || inputType === 'submit' || tagName === 'button') return;
        const labelText = sanitizeLabel(label.innerText) || resolveFallbackLabel(element);
        if (!labelText) return;
        // Skip OneTrust / cookie consent fields — these are cookie preferences, not application fields
        const isInsideOnetrust = !!element.closest('#onetrust-consent-sdk, .ot-sdk-container, [id*="onetrust"], [class*="onetrust"], .cc-window, [class*="cookie-consent"]');
        if (isInsideOnetrust) return;
        if (/\b(functional|targeting|performance|analytics|essential|strictly necessary)\s+cookies?\b/i.test(labelText)) return;
        // Skip IntlTelInput search and selected-flag inputs (phone country widgets)
        if (/^search$/i.test(labelText) && (inputType === 'text' || inputType === 'search')) return;
        // Skip IntlTelInput flag combobox ONLY when it's inside the .iti phone widget container.
        // "Country" can also be a legitimate required React Select for country-of-residence.
        const elemName = (element as HTMLInputElement).name ?? '';
        const isInsideIti = !!element.closest('.iti, [class*="iti__"]');
        if ((targetId === 'country' || elemName === 'country') && isInsideIti) return;
        // Also skip by id containing "iti" (international telephone input variant)
        if (targetId && /\biti[-_]/i.test(targetId)) return;
        // Skip bare "Search" combobox (IntlTelInput's country search input)
        // Do NOT skip "Country" combobox — that's a real required Country field.
        // IntlTelInput's country selector is already blocked by id/name="country" checks above.
        if (/^(search)$/i.test(labelText) && role === 'combobox') return;
        seenIds.add(targetId);
        const meta = extractMeta(element, labelText);
        results.push({ fieldLabel: labelText, fieldId: targetId, tagName, inputType, role, required: (element as HTMLInputElement).required, ...meta });
      });

      // Pass 2 — wrapping labels (Lever, Ashby — no label[for])
      document.querySelectorAll<HTMLLabelElement>('label').forEach((label, idx) => {
        if (label.getAttribute('for')) return;
        const element = label.querySelector(
          'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=image]), select, textarea',
        ) as HTMLElement | null;
        if (!element) return;
        const tagName = element.tagName.toLowerCase();
        const inputType = ((element as HTMLInputElement).type ?? '').toLowerCase();
        if (inputType === 'hidden' || inputType === 'submit' || inputType === 'button') return;
        if (!element.id) element.id = `_lnv_w_${idx}`;
        if (seenIds.has(element.id)) return;
        const labelText = sanitizeLabel(label.innerText) || resolveFallbackLabel(element);
        if (!labelText || labelText.length > 120) return;
        seenIds.add(element.id);
        const meta = extractMeta(element, labelText);
        results.push({ fieldLabel: labelText, fieldId: element.id, tagName, inputType, role: (element.getAttribute('role') ?? '').toLowerCase(), required: (element as HTMLInputElement).required, ...meta });
      });

      // Pass 3 — aria-label inputs not yet captured (Ashby React components)
      document.querySelectorAll<HTMLInputElement>('input[aria-label], select[aria-label], textarea[aria-label]').forEach((el, idx) => {
        if (!el.id) el.id = `_lnv_a_${idx}`;
        if (seenIds.has(el.id)) return;
        const inputType = (el.type ?? '').toLowerCase();
        if (inputType === 'hidden' || inputType === 'submit' || inputType === 'button') return;
        const labelText = sanitizeLabel(el.getAttribute('aria-label')) || resolveFallbackLabel(el);
        if (!labelText) return;
        seenIds.add(el.id);
        results.push({ fieldLabel: labelText, fieldId: el.id, tagName: el.tagName.toLowerCase(), inputType, role: (el.getAttribute('role') ?? '').toLowerCase(), required: el.required });
      });

      // Pass 4 — Greenhouse React Select hidden required sentinels with no id.
      // These are aria-hidden text inputs that act as required-field validators for React Select.
      // Since they have no id, label[for] can't find them. We walk up to find the question label.
      document.querySelectorAll<HTMLInputElement>('input[class*="requiredInput"][required]:not([id])').forEach((el, idx) => {
        const newId = `_lnv_req_${idx}`;
        // Find the nearest label text by walking up the DOM
        let container: HTMLElement | null = el.parentElement;
        let labelText = '';
        while (container && container !== document.body) {
          // Look for a label or heading element that describes this field
          const lbl = container.querySelector('label') as HTMLLabelElement | null;
          if (lbl && lbl.innerText.trim()) {
            const candidate = sanitizeLabel(lbl.innerText);
            if (candidate) {
              labelText = candidate;
              break;
            }
          }
          // Check for a legend element (fieldset)
          const legend = container.querySelector('legend') as HTMLElement | null;
          if (legend && legend.innerText.trim()) {
            const candidate = sanitizeLabel(legend.innerText);
            if (candidate) {
              labelText = candidate;
              break;
            }
          }
          container = container.parentElement;
        }
        if (!labelText || labelText.length > 120 || seenIds.has(newId)) return;
        // Skip if the same label was already captured by a previous pass
        if (results.some((r) => r.fieldLabel === labelText)) return;

        // Find the React Select control wrapper (the actual clickable div) so we can ID IT,
        // not the hidden sentinel. Clicking the sentinel does nothing — only the control opens the dropdown.
        let ctrl: HTMLElement | null = null;
        let searchNode: HTMLElement | null = el.parentElement;
        for (let depth = 0; depth < 6 && searchNode && searchNode !== document.body; depth++) {
          // Prefer select__control over select__container — control is the clickable button;
          // container is its wrapper and won't open the dropdown when clicked.
          ctrl = (searchNode.querySelector('[class*="select__control"]') as HTMLElement | null)
              ?? (searchNode.querySelector('[class*="select__container"]') as HTMLElement | null);
          if (ctrl) break;
          searchNode = searchNode.parentElement;
        }

        // Assign the generated ID to the control (clickable) if found, else fall back to the sentinel
        const targetEl = ctrl ?? el;
        if (!targetEl.id) targetEl.id = newId;
        seenIds.add(newId);
        // These are React Select hidden sentinels — treat as combobox
        results.push({ fieldLabel: labelText, fieldId: targetEl.id, tagName: targetEl.tagName.toLowerCase(), inputType: 'text', role: 'combobox', required: true });
      });

      return results;
    });

    const typedRaw = rawFields.map((r) => ({
      fieldLabel: r.fieldLabel,
      fieldId: r.fieldId,
      fieldType: toFormFieldType(r.tagName, r.inputType, r.role),
      required: r.required,
      groupName: r.groupName ?? null,
      groupLabel: r.groupLabel ?? null,
      options: r.options,
    }));

    // Stage 1–3: profile, deterministic rules, recall library (all synchronous)
    const mappedFields: FormField[] = typedRaw.map((raw) => {
      if (raw.fieldType === FormFieldType.File) {
        return { ...raw, personaFieldMapped: null, answer: null };
      }
      const isChoiceWithGroup =
        (raw.fieldType === FormFieldType.Radio || raw.fieldType === FormFieldType.Checkbox) &&
        Boolean(raw.groupLabel);
      let resolved = isChoiceWithGroup
        ? this.answerResolverService.resolve({
            fieldLabel: raw.groupLabel!,
            fieldType: raw.fieldType,
            fieldId: raw.fieldId,
            required: raw.required,
            companyName: listing.companyName,
            profile,
          })
        : null;
      if (!resolved || resolved.value === null) {
        resolved = this.answerResolverService.resolve({
          fieldLabel: raw.fieldLabel,
          fieldType: raw.fieldType,
          fieldId: raw.fieldId,
          required: raw.required,
          companyName: listing.companyName,
          profile,
        });
      }
      return {
        ...raw,
        answer: resolved.value,
        personaFieldMapped: resolved.sourceKey,
      };
    });

    // Stage 4: Oracle LLM — batch-answer all still-unresolved text/textarea/combobox/select/required choice fields
    const needsLlmText = mappedFields.filter(
      (f) =>
        f.answer === null &&
        (f.fieldType === FormFieldType.Text || f.fieldType === FormFieldType.Textarea),
    );
    const needsLlmSelect = mappedFields.filter(
      (f) => f.answer === null && f.fieldType === FormFieldType.Select,
    );

    // Group unresolved required RADIO / CHECKBOX questions (skipping groups already satisfied in Stage 1–3)
    const satisfiedChoiceKeys = new Set<string>();
    for (const f of mappedFields) {
      if ((f.fieldType !== FormFieldType.Radio && f.fieldType !== FormFieldType.Checkbox) || f.answer === null) continue;
      if (f.groupName) satisfiedChoiceKeys.add(`name:${f.groupName}`);
      if (f.groupLabel) satisfiedChoiceKeys.add(`lbl:${f.groupLabel}`);
    }
    const unresolvedChoiceGroups = new Map<string, { prompt: string; fieldType: FormFieldType; members: FormField[]; options: string[] }>();
    for (const f of mappedFields) {
      if ((f.fieldType !== FormFieldType.Radio && f.fieldType !== FormFieldType.Checkbox) || f.answer !== null) continue;
      if ((f.groupName && satisfiedChoiceKeys.has(`name:${f.groupName}`)) || (f.groupLabel && satisfiedChoiceKeys.has(`lbl:${f.groupLabel}`))) {
        continue;
      }
      const key = (f.groupName && `name:${f.groupName}`) || (f.groupLabel && `lbl:${f.groupLabel}`) || `id:${f.fieldId}`;
      let g = unresolvedChoiceGroups.get(key);
      if (!g) {
        g = { prompt: f.groupLabel || f.fieldLabel, fieldType: f.fieldType, members: [], options: [] };
        unresolvedChoiceGroups.set(key, g);
      }
      g.members.push(f);
    }
    const requiredChoiceGroups = Array.from(unresolvedChoiceGroups.values())
      .filter((g) => g.members.some((m) => m.required))
      .map((g) => {
        const opts = g.members.length > 1
          ? Array.from(new Set(g.members.map((m) => m.fieldLabel.trim()).filter(Boolean)))
          : ['Yes', 'No'];
        return { ...g, options: opts.slice(0, 25) };
      });

    // For comboboxes: expand each one to collect available options first
    const comboboxOptions = new Map<string, string[]>();
    const needsLlmCombobox = mappedFields.filter(
      (f) => f.answer === null && f.fieldType === FormFieldType.Combobox,
    );
    for (const field of needsLlmCombobox) {
      try {
        await page.locator(`[id="${field.fieldId}"]`).click({ timeout: 2000 });
        await page.waitForTimeout(400);
        const opts = await page.locator('[role="option"]').allTextContents();
        const cleaned = opts.map((o) => o.trim()).filter(Boolean);
        if (cleaned.length > 0) comboboxOptions.set(field.fieldLabel, cleaned);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
      } catch { /* combobox not openable — skip */ }
    }

    const NOISE_LABEL_RE = /^(?:search|textbox|select\.{0,3}|month|day|year|i do not want to answer|podcast|n\/a)$/i;
    const isNoiseLabel = (lbl: string) =>
      !lbl.trim() || NOISE_LABEL_RE.test(lbl.trim()) || /public burden statement|paperwork reduction act/i.test(lbl);

    const llmBatchItems = [
      ...needsLlmText.filter((f) => !isNoiseLabel(f.fieldLabel)).map((f) => ({
        fieldLabel: f.fieldLabel,
        fieldType: f.fieldType as 'TEXT' | 'TEXTAREA',
        required: f.required,
      })),
      ...needsLlmCombobox.filter((f) => !isNoiseLabel(f.fieldLabel)).map((f) => ({
        fieldLabel: f.fieldLabel,
        fieldType: 'COMBOBOX' as const,
        required: f.required,
        options: comboboxOptions.get(f.fieldLabel),
      })),
      ...needsLlmSelect.filter((f) => !isNoiseLabel(f.fieldLabel)).map((f) => ({
        fieldLabel: f.fieldLabel,
        fieldType: 'SELECT' as const,
        required: f.required,
        options: f.options,
      })),
      ...requiredChoiceGroups.filter((g) => !isNoiseLabel(g.prompt)).map((g) => ({
        fieldLabel: g.prompt,
        fieldType: (g.fieldType === FormFieldType.Checkbox ? 'CHECKBOX' : 'RADIO') as 'RADIO' | 'CHECKBOX',
        required: true,
        options: g.options,
      })),
    ];

    if (llmBatchItems.length > 0 && this.oracleService.available) {
      const profileSummary = this.buildProfileSummary(profile.candidateProfileId);
      const llmAnswers = await this.oracleService.batchAnswer(
        llmBatchItems,
        { companyName: listing.companyName, jobTitle: listing.jobTitle, profileSummary },
      );

      for (const field of mappedFields) {
        if (field.fieldType === FormFieldType.Radio || field.fieldType === FormFieldType.Checkbox) continue;
        const llmAnswer = llmAnswers.get(field.fieldLabel);
        if (!llmAnswer) continue;
        field.answer = llmAnswer;
        field.personaFieldMapped = 'oracle:llm';
        // Auto-persist multi-word text/textarea answers to Recall (skip 1-word labels and choice/select fields)
        const lblTrim = field.fieldLabel.trim();
        if ((field.fieldType === FormFieldType.Text || field.fieldType === FormFieldType.Textarea) && lblTrim.includes(' ') && lblTrim.length >= 10) {
          try {
            await this.recallService.addAnswer({
              questionLabel: field.fieldLabel,
              answerText: llmAnswer,
              companyName: null,
            });
          } catch { /* duplicate — already in library */ }
        }
      }

      for (const group of requiredChoiceGroups) {
        const llmAnswer = llmAnswers.get(group.prompt);
        if (!llmAnswer) continue;
        for (const member of group.members) {
          member.answer = llmAnswer;
          member.personaFieldMapped = 'oracle:llm';
        }
      }
    }

    const filledFields: FormField[] = [];
    const unansweredFields: FormField[] = [];

    for (const field of mappedFields) {
      if (field.fieldType === FormFieldType.File) {
        if (!resumeReady) {
          unansweredFields.push(field);
          continue;
        }
      } else if (field.answer === '') {
        // Rule intentionally resolved to blank / unchecked (e.g. skip option or follow-up)
        continue;
      } else if (!field.answer) {
        // For select/combobox with no answer: try to pick "Prefer not to answer" / "Decline"
        // option so the form doesn't block on required demographic fields (CareerOS approach)
        if (
          field.fieldType === FormFieldType.Select &&
          field.required === false
        ) {
          const declineResult = await page.evaluate((id: string) => {
            const el = document.getElementById(id) as HTMLSelectElement | null;
            if (!el || el.tagName !== 'SELECT') return false;
            const DECLINE = ['prefer not', 'decline', 'choose not', 'do not wish'];
            for (const opt of Array.from(el.options)) {
              const t = opt.text.toLowerCase();
              if (DECLINE.some((d) => t.includes(d))) {
                el.value = opt.value;
                el.dispatchEvent(new Event('change', { bubbles: true }));
                return true;
              }
            }
            return false;
          }, field.fieldId).catch(() => false);
          if (declineResult) {
            filledFields.push({ ...field, answer: 'Prefer not to answer', personaFieldMapped: 'rule:decline_option' });
            continue;
          }
        }
        const opts = field.options ?? comboboxOptions.get(field.fieldLabel);
        unansweredFields.push(opts?.length ? { ...field, options: opts.slice(0, 20) } : field);
        continue;
      }

      try {
        const selector = `[id="${field.fieldId}"]`;

        if (field.fieldType === FormFieldType.File) {
          await page
            .locator(selector)
            .setInputFiles(absoluteResumePath!, { noWaitAfter: true });
          filledFields.push({
            ...field,
            personaFieldMapped: `resume:${primaryResume!.resumeFileId}`,
          });
        } else if (
          field.fieldType === FormFieldType.Text ||
          field.fieldType === FormFieldType.Textarea
        ) {
          await this.reactFill(page, selector, field.answer!);
          filledFields.push(field);
        } else if (field.fieldType === FormFieldType.Radio) {
          // Only click this radio option when its label text closely matches the answer.
          // This prevents the case where three options all match "/veteran/i" and the last
          // one ("I decline to self-identify") overwrites the correct earlier selection.
          const labelN = field.fieldLabel.toLowerCase().replace(/\s+/g, ' ').trim();
          const answerN = field.answer!.toLowerCase().replace(/\s+/g, ' ').trim();
          const isExact = labelN === answerN;
          const shortLen = Math.min(labelN.length, answerN.length);
          const longLen = Math.max(labelN.length, answerN.length);
          const isVeryClose =
            shortLen >= 10 &&
            (labelN.includes(answerN) || answerN.includes(labelN)) &&
            shortLen / longLen > 0.85;
          if (isExact || isVeryClose) {
            await page.locator(selector).click({ force: true, timeout: 3000 });
            filledFields.push(field);
          } else {
            unansweredFields.push(field);
            continue;
          }
        } else if (field.fieldType === FormFieldType.Combobox) {
          // Pre-attempt: for plain-text comboboxes (e.g. Greenhouse Location City),
          // try reactFill directly. React Select comboboxes will reset this, but plain text
          // comboboxes will keep the value. Also try finding by label text as fallback.
          await this.reactFill(page, selector, field.answer!).catch(() => {});
          // If field.fieldId was a dynamic _lnv_ ID that React cleared, try label-based fill
          if (/^(city|location.*city)$/i.test(field.fieldLabel)) {
            const cityFilled = await page.evaluate((val: string) => {
              // Find the city input by looking for inputs near "Location (City)" label text
              const labels = Array.from(document.querySelectorAll('label')) as HTMLLabelElement[];
              const cityLabel = labels.find((l) => /location.*city|^city$/i.test(l.textContent?.replace(/[*\s]+$/, '').trim() ?? ''));
              if (!cityLabel) return false;
              const targetId = cityLabel.getAttribute('for');
              const el = targetId ? document.getElementById(targetId) as HTMLInputElement | null :
                cityLabel.querySelector('input, [role="combobox"]') as HTMLInputElement | null;
              if (!el) return false;
              const proto = HTMLInputElement.prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
              if (setter) setter.call(el, val);
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
              el.dispatchEvent(new Event('blur', { bubbles: true }));
              return el.value !== '';
            }, field.answer!).catch(() => false);
            if (cityFilled) {
              filledFields.push(field);
              continue;
            }
          }
          const nativeAccepted = await page.evaluate((id: string) => {
            const el = document.getElementById(id) as HTMLInputElement | null;
            return el ? el.value !== '' : false;
          }, field.fieldId).catch(() => false);

          // Aggressively close any open dropdown / IntlTelInput before handling this combobox.
          // IntlTelInput can stay open after country selection and block React Select from opening.
          await page.keyboard.press('Escape').catch(() => {});
          await page.waitForTimeout(100);
          await page.keyboard.press('Escape').catch(() => {});
          await page.waitForTimeout(100);
          // Force-close IntlTelInput: remove visibility class AND set display:none.
          // ITI uses .iti__country-list--show to toggle visibility, not inline style alone.
          await page.evaluate(() => {
            document.querySelectorAll<HTMLElement>('.iti__country-list, [id*="__country-listbox"], [id*="iti-"][id*="listbox"]').forEach((list) => {
              list.classList.remove('iti__country-list--show');
              list.style.display = 'none';
              list.style.visibility = 'hidden';
              list.setAttribute('aria-hidden', 'true');
            });
            // Blur the ITI phone input to remove its open state
            const itiInput = document.querySelector<HTMLInputElement>('.iti input[type="tel"]');
            if (itiInput) itiInput.blur();
            (document.body as HTMLElement).click();
          }).catch(() => {});
          await page.waitForTimeout(150);

          // CareerOS: click the .select__control WRAPPER to open Greenhouse React Select.
          // Greenhouse's new form builder puts the hidden value input OUTSIDE .select__control
          // (as a sibling), so :has() fails.
          // Strategy: (1) label-proximity — find label[for=id], search within its field container;
          //           (2) DOM walk-up from hidden input; (3) sibling/grandparent scan.
          const resolvedWrapperId = await page.evaluate((id: string) => {
            const escId = id.replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~]/g, '\\$&');

            // ── Strategy 1: label-proximity (most accurate) ───────────────────
            const lbl = document.querySelector(`label[for="${escId}"]`) as HTMLElement | null;
            if (lbl) {
              // Look inside the nearest field/question container (Greenhouse wraps in fieldset or div.field)
              const container = lbl.closest('[class*="field"], [class*="question"], [class*="Field"], fieldset, [class*="form-group"]') as HTMLElement | null;
              if (container) {
                const ctrl = (container.querySelector('[class*="select__control"]') ?? container.querySelector('[class*="select__container"]')) as HTMLElement | null;
                if (ctrl) {
                  if (!ctrl.id) ctrl.id = `_lnv_lbl_${id}`;
                  return ctrl.id;
                }
              }
              // Try label's next sibling subtree
              const next = lbl.nextElementSibling as HTMLElement | null;
              if (next) {
                if ((next.className || '').includes('select')) {
                  if (!next.id) next.id = `_lnv_ns_${id}`;
                  return next.id;
                }
                const ctrl = (next.querySelector('[class*="select__control"]') ?? next.querySelector('[class*="select__container"]')) as HTMLElement | null;
                if (ctrl) {
                  if (!ctrl.id) ctrl.id = `_lnv_ns2_${id}`;
                  return ctrl.id;
                }
              }
              // Try label's parent subtree
              const lp = lbl.parentElement;
              if (lp) {
                const ctrl = (lp.querySelector('[class*="select__control"]') ?? lp.querySelector('[class*="select__container"]')) as HTMLElement | null;
                if (ctrl) {
                  if (!ctrl.id) ctrl.id = `_lnv_lp_${id}`;
                  return ctrl.id;
                }
              }
            }

            // ── Strategy 2: DOM walk-up from hidden input ─────────────────────
            const target = document.getElementById(id);
            if (!target) return null;
            let el: HTMLElement | null = target;
            while (el && el !== document.body) {
              const cls = (el as HTMLElement).className || '';
              if (cls.includes('select__control') || cls.includes('select__container')) {
                if (!el.id) el.id = `_lnv_ctrl_${id}`;
                return el.id;
              }
              el = el.parentElement;
            }

            // ── Strategy 3 & 4: wider ancestor scan (up to 6 levels up) ─────────
            let ancestorEl: HTMLElement | null = target.parentElement;
            for (let depth = 0; depth < 6 && ancestorEl && ancestorEl !== document.body; depth++) {
              const ctrl = (ancestorEl.querySelector('[class*="select__control"]') ?? ancestorEl.querySelector('[class*="select__container"]')) as HTMLElement | null;
              if (ctrl) {
                if (!ctrl.id) ctrl.id = `_lnv_anc${depth}_${id}`;
                return ctrl.id;
              }
              ancestorEl = ancestorEl.parentElement;
            }
            return null;
          }, field.fieldId);

          const clickTarget = resolvedWrapperId
            ? page.locator(`#${resolvedWrapperId}`).first()
            : page.locator(selector).first();
          // Scroll into view FIRST so the dropdown renders options (lazy sections)
          await clickTarget.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
          await clickTarget.click({ force: true, timeout: 3000 }).catch(async () => {
            await page.locator(selector).first().click({ force: true, timeout: 2000 }).catch(() => {});
          });
          await page.waitForTimeout(500);

          // Ensure any previous dropdown is closed before collecting new options
          await page.keyboard.press('Escape').catch(() => {});
          await page.waitForTimeout(200);

          // Re-open the dropdown after clearing any stale state
          await clickTarget.click({ force: true, timeout: 2000 }).catch(async () => {
            await page.locator(selector).first().click({ force: true, timeout: 1000 }).catch(() => {});
          });
          // Wait longer for React to render all options (Greenhouse React Select can be slow)
          await page.waitForTimeout(800);

          // Collect all visible options first (CareerOS greenhouse_adapter approach)
          // React Select uses div[role="option"]; IntlTelInput uses li[role="option"].
          // Using div[role="option"] naturally excludes IntlTelInput's li country items
          // even when they don't have .iti__country class (newer IntlTelInput versions).
          const optionEls = page.locator('div[role="option"], .select__option, div[class*="select__option"]');
          const allOptionTexts = await optionEls.allInnerTexts().catch(() => [] as string[]);
          const cleanOptions = allOptionTexts.map((t) => t.trim()).filter((t) => t && !/^(select\.\.\.|--|choose)$/i.test(t));

          this.logger.debug(`Combobox '${field.fieldLabel}' (ans='${field.answer}'): ${cleanOptions.length} options [${cleanOptions.slice(0, 3).join(' | ')}]`);
          // If 0 options, dump the full DOM option count for diagnostics
          if (cleanOptions.length === 0) {
            const domDiag = await page.evaluate(() => {
              const counts: Record<string, number> = {};
              const q = (sel: string) => { const n = document.querySelectorAll(sel).length; if (n > 0) counts[sel] = n; };
              q('[role="option"]'); q('.select__option'); q('[role="listbox"] > *');
              q('ul[role="listbox"] li'); q('[class*="option"]'); q('[class*="dropdown"] li');
              q('.pac-item'); q('[class*="Dropdown"] li'); q('[aria-selected]');
              return counts;
            }).catch(() => ({}));
            if (Object.keys(domDiag).length > 0) {
              this.logger.debug(`DOM option diag: ${JSON.stringify(domDiag)}`);
            }
          }

          // If no options rendered, scroll into view and retry with longer wait (CareerOS approach)
          if (cleanOptions.length === 0) {
            await page.locator(selector).first().scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
            // Reuse the same resolvedWrapperId for retry click
            const retryTarget = resolvedWrapperId
              ? page.locator(`#${resolvedWrapperId}`).first()
              : page.locator(selector).first();
            await retryTarget.click({ force: true, timeout: 2000 }).catch(() => {});
            await page.waitForTimeout(1500);
            const retryTexts = await optionEls.allInnerTexts().catch(() => [] as string[]);
            const retryClean = retryTexts.map((t) => t.trim()).filter((t) => t && !/^(select\.\.\.|--|choose)$/i.test(t));
            if (retryClean.length > 0) {
              cleanOptions.push(...retryClean);
            } else {
              // Last resort: type the answer to trigger React Select filter (CareerOS fallback)
              // IMPORTANT: use keyboard.type() not fill() — we need to type into the FOCUSED
              // visible search input inside React Select, not the hidden value input.
              await page.keyboard.type(field.answer!, { delay: 40 }).catch(() => {});
              await page.waitForTimeout(1000);
              let typeFilterClean: string[] = [];
              const typeFilterTexts = await optionEls.allInnerTexts().catch(() => [] as string[]);
              typeFilterClean = typeFilterTexts.map((t) => t.trim()).filter((t) => t && !/^(select\.\.\.|--|choose)$/i.test(t));

              // City fallback: "Redmond" might not be in the list; try Seattle metro alternatives
              if (typeFilterClean.length === 0 && /^(city|location.*city)$/i.test(field.fieldLabel)) {
                const CITY_ALTS = ['Bellevue', 'Seattle', 'WA', 'Washington', 'New York', 'Remote'];
                for (const alt of CITY_ALTS) {
                  await page.keyboard.press('Control+a').catch(() => {});
                  await page.keyboard.press('Backspace').catch(() => {});
                  await page.keyboard.type(alt, { delay: 40 }).catch(() => {});
                  await page.waitForTimeout(800);
                  const altTexts = await optionEls.allInnerTexts().catch(() => [] as string[]);
                  const altClean = altTexts.map((t) => t.trim()).filter((t) => t && !/^(select\.\.\.|--|choose)$/i.test(t));
                  if (altClean.length > 0) { typeFilterClean.push(...altClean); break; }
                }
              }

              if (typeFilterClean.length > 0) {
                cleanOptions.push(...typeFilterClean);
              } else {
                // Final fallback: press Enter to accept typed value (Creatable React Select)
                await page.keyboard.press('Enter').catch(() => {});
                await page.waitForTimeout(400);
                // Check if the value was actually accepted (hidden input non-empty)
                const accepted = await page.evaluate((id: string) => {
                  const el = document.getElementById(id) as HTMLInputElement | null;
                  return el ? el.value !== '' : false;
                }, field.fieldId).catch(() => false);
                if (accepted) {
                  filledFields.push(field);
                } else {
                  await page.keyboard.press('Escape').catch(() => {});
                  unansweredFields.push({ ...field, answer: null, personaFieldMapped: null });
                }
                continue;
              }
            }
          }

          // Phone country code dropdown detection (CareerOS: is_phone_country_field)
          // IntlTelInput renders options like "United States+1", "Afghanistan+93" etc.
          const isPhoneCountry = cleanOptions.length > 10 &&
            cleanOptions.slice(0, 8).filter((o) => /\+\d{1,3}$/.test(o)).length >= 5;
          if (isPhoneCountry) {
            // CareerOS: use intl-tel-input JS API directly — no UI interaction, no stale dropdown
            await page.evaluate(() => {
              const input = (document.querySelector('#phone') ||
                document.querySelector('input[type="tel"][name="phone"]') ||
                document.querySelector('input[type="tel"]')) as HTMLInputElement | null;
              if (!input) return;
              const g = (window as any).intlTelInputGlobals;
              if (g && typeof g.getInstance === 'function') {
                const iti = g.getInstance(input);
                if (iti && typeof iti.setCountry === 'function') {
                  iti.setCountry('us');
                  // Close the dropdown immediately — setCountry alone leaves it open
                  if (typeof iti.closeDropdown === 'function') iti.closeDropdown();
                  return;
                }
              }
              // Fallback: click flag + click US option
              const root = input.closest('.iti');
              const flag = root?.querySelector('.iti__selected-country, .iti__selected-flag') as HTMLElement | null;
              if (flag) flag.click();
              const us = document.querySelector('[data-country-code="us"], .iti__country[data-dial-code="1"]') as HTMLElement | null;
              if (us) us.click();
            }).catch(() => {});
            // Force-close ITI via CSS as well (setCountry + closeDropdown may not fully close in headless)
            await page.evaluate(() => {
              document.querySelectorAll<HTMLElement>('.iti__country-list, [id*="__country-listbox"], [id*="iti-"][id*="listbox"]').forEach((list) => {
                list.classList.remove('iti__country-list--show');
                list.style.display = 'none';
                list.style.visibility = 'hidden';
                list.setAttribute('aria-hidden', 'true');
              });
              const itiInput = document.querySelector<HTMLInputElement>('.iti input[type="tel"]');
              if (itiInput) itiInput.blur();
              (document.body as HTMLElement).click();
            }).catch(() => {});
            await page.keyboard.press('Escape').catch(() => {});
            await page.waitForTimeout(500);
            filledFields.push({ ...field, answer: '+1', personaFieldMapped: 'rule:phone_country_us' });
            continue;
          }

          // If options still look like phone countries (stale IntlTelInput dropdown),
          // close via API and skip — don't open it again
          if (cleanOptions.length > 10 && cleanOptions.slice(0, 3).filter((o) => /\+\d{1,3}/.test(o)).length >= 2) {
            this.logger.warn(`Combobox '${field.fieldLabel}': stale phone country dropdown — closing via Escape and skipping`);
            await page.keyboard.press('Escape').catch(() => {});
            await page.keyboard.press('Escape').catch(() => {});
            await page.waitForTimeout(400);
            unansweredFields.push({ ...field, answer: null, personaFieldMapped: null });
            continue;
          }

          // Synonym-aware scoring (same logic as Select handling, CareerOS approach)
          function scoreComboOption(o: string, v: string): number {
            const normQ = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').toLowerCase().trim();
            const oc = normQ(o);
            const vc = normQ(v);
            if (oc === vc) return 100;
            // Guard against 'male' matching 'female'/'woman' and handle Man / Cis-man variants
            if (vc === 'male') {
              if (oc.includes('female') || oc.includes('woman') || oc.includes('trans')) return 0;
              if (oc === 'man' || oc === 'cis-man' || oc === 'cisgender man' || oc === 'male') return 95;
            }
            // Familiarity dropdowns (e.g. Upstart / Faire)
            if (vc.includes('familiar')) {
              if (oc.includes('familiar')) return 85;
              if (oc.includes('heard of')) return 80;
            }
            // Race / Ethnicity preference for Asian / South Asian over East Asian
            if (vc === 'asian') {
              if (oc.includes('south asian')) return 95;
              if (oc.startsWith('asian')) return 92;
              if (oc.includes('east asian')) return 70;
            }
            // US State abbreviation <-> full name
            const US_STATES: Record<string, string> = {
              al: 'alabama', ak: 'alaska', az: 'arizona', ar: 'arkansas', ca: 'california',
              co: 'colorado', ct: 'connecticut', de: 'delaware', dc: 'district of columbia',
              fl: 'florida', ga: 'georgia', hi: 'hawaii', id: 'idaho', il: 'illinois',
              in: 'indiana', ia: 'iowa', ks: 'kansas', ky: 'kentucky', la: 'louisiana',
              me: 'maine', md: 'maryland', ma: 'massachusetts', mi: 'michigan', mn: 'minnesota',
              ms: 'mississippi', mo: 'missouri', mt: 'montana', ne: 'nebraska', nv: 'nevada',
              nh: 'new hampshire', nj: 'new jersey', nm: 'new mexico', ny: 'new york',
              nc: 'north carolina', nd: 'north dakota', oh: 'ohio', ok: 'oklahoma', or: 'oregon',
              pa: 'pennsylvania', ri: 'rhode island', sc: 'south carolina', sd: 'south dakota',
              tn: 'tennessee', tx: 'texas', ut: 'utah', vt: 'vermont', va: 'virginia',
              wa: 'washington', wv: 'west virginia', wi: 'wisconsin', wy: 'wyoming',
            };
            if (US_STATES[vc] === oc || US_STATES[oc] === vc) return 95;
            if (vc.length <= 4) {
              const esc = vc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              if (new RegExp(`(?:^|\\b)${esc}(?:\\b|$)`).test(oc)) return 80;
            } else if (oc.includes(vc) || vc.includes(oc)) {
              return 80;
            }
            const DECLINE = ['prefer not', 'decline', 'choose not', 'do not wish', "don't wish"];
            const isDcl = (s: string) => DECLINE.some((d) => s.includes(d));
            if (isDcl(oc) && isDcl(vc)) return 90;
            // "I am not a protected veteran" ↔ "I have never served" / "No, I am not a veteran" / various phrasings
            const isNotVet = (s: string) =>
              s.includes('not a protected veteran') || s.includes('no military') ||
              s.includes('non veteran') || s.includes('non-protected veteran') ||
              s.includes('i am not a protected veteran') || s.includes('never served in the military') ||
              s.includes('i identify as a non-protected veteran') ||
              // Chime / some ATSes use "No, I am not a veteran" (without "protected")
              /\bno[,\s]+i am not a veteran\b|^no[,\s]+not a veteran\b/i.test(s) ||
              (s.includes('not a veteran') && !s.includes('protected veteran') && !s.includes('classification'));
            if (isNotVet(oc) && isNotVet(vc)) return 90;
            const isNoDisab = (s: string) => s.includes('do not have a disability') || s.includes("don't have a disability") || s.includes('no disability');
            if (isNoDisab(oc) && isNoDisab(vc)) return 90;
            if (isNoDisab(vc) && oc.includes('none of these apply')) return 85;
            const AGREE = ['i agree', 'i consent', 'i accept', 'i certify', 'i acknowledge', 'i understand and agree', 'i will read'];
            const isAffirmative = (s: string) => s === 'yes' || s === 'i agree' || s === 'agree' || s === 'accept' || s === 'i accept' || AGREE.some((a) => s.startsWith(a));
            if (AGREE.some((a) => oc.startsWith(a)) && isAffirmative(vc)) return 85;
            // "I agree" / affirmative answer ↔ option "Yes" (DoorDash Privacy Ack shows [Yes | No])
            if (isAffirmative(vc) && oc === 'yes') return 83;
            // Affirmative consent/processing of personal data ↔ acknowledge/consent/accept/understand options
            if (isAffirmative(vc) && (oc.includes('acknowledge') || oc.includes('consent') || oc.includes('accept') || oc.includes('understand'))) return 80;
            // "I agree" answer ↔ option with "agree" anywhere (e.g. "I understand and agree to...")
            if ((vc === 'i agree' || vc === 'agree' || vc === 'yes') && oc.includes('agree')) return 75;
            // "I agree" ↔ single-step "I will read..." (mandatory prerequisite before the actual agreement)
            if ((vc === 'i agree' || vc === 'agree') && oc.includes('i will read')) return 70;
            // Sponsorship-aware work auth match
            if (vc.includes('sponsorship') && oc.includes('sponsor') && !oc.includes('not authorized')) return 85;
            // Location → Country / State fallback (e.g. 'redmond, wa' ↔ 'united states' / 'usa' / 'washington')
            if ((vc.includes('redmond') || vc.includes(', wa')) && (oc === 'united states' || oc === 'united states of america' || oc === 'usa' || oc === 'us' || oc === 'washington')) return 80;
            // Numeric decimal/float range matching (GPA 3.7 ↔ "3.6 - 4.0", "3.0 or under", "3.5+")
            const numVal = parseFloat(vc);
            if (!isNaN(numVal)) {
              const rangeM = oc.match(/(\d+(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:\.\d+)?)/i);
              if (rangeM) {
                const lo = parseFloat(rangeM[1]!);
                const hi = parseFloat(rangeM[2]!);
                if (numVal >= lo && numVal <= hi) return 85;
              }
              const underM = oc.match(/(?:under|below|less than|or under)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*or under/i);
              if (underM) {
                const lim = parseFloat(underM[1] ?? underM[2]!);
                if (numVal <= lim) return 80;
              }
              const plusM = oc.match(/(\d+(?:\.\d+)?)\+|(?:over|above|more than|at least)\s*(\d+(?:\.\d+)?)/i);
              if (plusM) {
                const lim = parseFloat(plusM[1] ?? plusM[2]!);
                if (numVal >= lim) return 80;
              }
            }
            // Numeric years ↔ range options ("Less than 5 years", "5-7 years", "8-10 years", etc.)
            const yearVal = parseInt(vc, 10);
            if (!isNaN(yearVal) && /year/i.test(oc)) {
              if (/less than 5|under 5|fewer than 5|0\s*[-–]\s*4/i.test(oc) && yearVal < 5) return 80;
              if (/\b5\s*[-–to]\s*7\b/i.test(oc) && yearVal >= 5 && yearVal <= 7) return 80;
              if (/\b8\s*[-–to]\s*10\b/i.test(oc) && yearVal >= 8 && yearVal <= 10) return 80;
              if (/11\+|more than 10|over 10|10\+/i.test(oc) && yearVal >= 11) return 80;
            }
            // "No" answer ↔ "I have never worked at X" / "No, never" options (CareerOS synonym)
            if (vc === 'no' && (oc.includes('never worked') || oc.includes("haven't worked") || oc.includes('have never worked'))) return 85;
            // "Yes" answer ↔ "I currently work at X" / "I have worked at X" options
            if (vc === 'yes' && (oc.includes('currently work') || oc.includes('i have worked') || oc.includes('previously worked'))) return 70;
            // "Yes" / affirmative ↔ "I am authorized/authorised to work..." (work auth comboboxes with verbose options)
            if (isAffirmative(vc) && (oc.includes('authorized to work') || oc.includes('authorised to work')) && !oc.includes('renew') && !oc.includes('sponsor')) return 85;
            // "No" ↔ work auth option that requires sponsorship/renewal
            if (vc === 'no' && oc.includes('requires a renewal or sponsorship')) return 70;
            // "LinkedIn" ↔ "Social Media" / job board options (LinkedIn is a social media platform)
            if (vc === 'linkedin' && (oc.includes('social') || oc.includes('indeed') || oc.includes('glassdoor') || oc.includes('linkedin'))) return 75;
            // "Job board" ↔ "Job Board" / "Indeed" / similar
            if (vc.includes('job board') && (oc.includes('indeed') || oc.includes('glassdoor') || oc.includes('job board') || oc.includes('job site'))) return 70;
            // Country abbreviation synonyms: "United States" ↔ "USA" / "US"
            const USA_FORMS = ['united states', 'united states of america', 'usa', 'us'];
            if (USA_FORMS.includes(vc) && USA_FORMS.includes(oc)) return 90;
            // "I agree" / affirmative ↔ "Consent" single-option (Brex GDPR consent)
            if (isAffirmative(vc) && oc === 'consent') return 85;
            // Location fuzzy match: "bellevue, wa" ↔ "seattle, wa" (Seattle metro)
            const SEATTLE_METRO = ['seattle', 'bellevue', 'redmond', 'kirkland', 'tacoma', 'bothell', 'renton'];
            const isSeattle = (s: string) => SEATTLE_METRO.some((city) => s.includes(city));
            if (isSeattle(oc) && isSeattle(vc)) return 70;
            return 0;
          }

          let bestOption: string | null = null;
          let bestScore = 0;
          for (const optText of cleanOptions) {
            const score = scoreComboOption(optText, field.answer!);
            if (score > bestScore) { bestScore = score; bestOption = optText; }
          }

          // Single-option fallback: if only 1 option and no match, select it (mandatory step)
          if (!bestOption && cleanOptions.length === 1) {
            bestOption = cleanOptions[0]!;
            bestScore = 65; // below threshold but we'll force it
          }

          if (bestOption && bestScore >= 65) {
            const matchLoc = optionEls.filter({ hasText: bestOption }).first();
            await matchLoc.click({ force: true, timeout: 5000 }).catch(() => {});
            filledFields.push(field);
          } else {
            // Try regex fallback for simple answers
            const escapedAnswer = field.answer!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regexLoc = optionEls.filter({ hasText: new RegExp(escapedAnswer, 'i') }).first();
            const regexVisible = await regexLoc.isVisible({ timeout: 1000 }).catch(() => false);
            if (regexVisible) {
              await regexLoc.click({ force: true, timeout: 5000 });
              filledFields.push(field);
            } else {
              await page.keyboard.press('Escape').catch(() => {});
              this.logger.warn(`No combobox option matched '${field.answer}' for '${field.fieldLabel}' (available: [${cleanOptions.slice(0, 5).join(' | ')}])`);
              unansweredFields.push({
                ...field,
                answer: null,
                personaFieldMapped: null,
                ...(cleanOptions.length > 0 ? { options: cleanOptions.slice(0, 20) } : {}),
              });
              continue;
            }
          }
        } else if (field.fieldType === FormFieldType.Select) {
          type SelectResult =
            | { matched: true; optionText: string }
            | { matched: false; available: string[] };
          const result = await page.evaluate(
            ({ fieldId, answer }: { fieldId: string; answer: string }): SelectResult => {
              const el = document.getElementById(fieldId) as HTMLSelectElement | null;
              if (!el || el.tagName !== 'SELECT') return { matched: false, available: [] };
              const target = answer.toLowerCase().trim();

              function scoreOption(optText: string, val: string): number {
                const o = optText.toLowerCase().trim();
                if (o === val) return 100;
                if (o.includes(val) || val.includes(o)) return 80;
                const DECLINE = ['prefer not', 'decline', 'choose not', 'do not wish', "don't wish"];
                const isDecline = (s: string) => DECLINE.some((d) => s.includes(d));
                if (isDecline(o) && isDecline(val)) return 90;
                const isNotVet = (s: string) => s.includes('not a protected veteran') || s.includes('no military') || s.includes('non veteran') || s.includes('i am not a veteran');
                if (isNotVet(o) && isNotVet(val)) return 90;
                const isNoDisab = (s: string) => s.includes('do not have a disability') || s.includes("don't have a disability") || s.includes('no disability');
                if (isNoDisab(o) && isNoDisab(val)) return 90;
                const AGREE = ['i agree', 'i consent', 'i accept', 'i certify', 'i acknowledge'];
                if (AGREE.some((a) => o.startsWith(a)) && (val === 'yes' || val === 'i agree' || val === 'agree' || val.startsWith('i agree'))) return 85;
                return 0;
              }

              let best: HTMLOptionElement | null = null;
              let bestScore = 0;
              for (const opt of Array.from(el.options)) {
                const text = opt.text.trim();
                if (!text || text.toLowerCase() === 'select...') continue;
                const score = scoreOption(text, target);
                if (score > bestScore) { bestScore = score; best = opt; }
              }
              if (!best || bestScore === 0) {
                return { matched: false, available: Array.from(el.options).map((o) => o.text.trim()).filter(Boolean) };
              }
              el.value = best.value;
              el.dispatchEvent(new Event('change', { bubbles: true }));
              const jq = (window as any).$;
              if (typeof jq !== 'undefined') jq(el).trigger('change.select2');
              return { matched: true, optionText: best.text.trim() };
            },
            { fieldId: field.fieldId, answer: field.answer! },
          );
          if (result.matched) {
            filledFields.push(field);
          } else {
            this.logger.warn(
              `No option matched '${field.answer}' for '${field.fieldLabel}'. Available: [${result.available.slice(0, 8).join(' | ')}]`,
            );
            const cleanAvail = result.available.filter((t) => t && !/^(select\.\.\.|--|choose)$/i.test(t));
            unansweredFields.push({
              ...field,
              answer: null,
              personaFieldMapped: null,
              ...(cleanAvail.length > 0 ? { options: cleanAvail.slice(0, 20) } : {}),
            });
            continue;
          }
        } else if (field.fieldType === FormFieldType.Checkbox) {
          // Check when answer says "yes" OR when the label exactly matches the answer
          // (CareerOS: pick the specific "How did you hear" / source checkbox by label match)
          const ans = (field.answer ?? '').trim();
          const shouldCheckByAgreement = /^(yes|true|agree|accept|acknowledge|consent|certify|i agree|i certify|i acknowledge)$/i.test(ans);
          const labelMatchesAnswer = field.fieldLabel.toLowerCase().trim() === ans.toLowerCase().trim();
          if (shouldCheckByAgreement || labelMatchesAnswer) {
            await page
              .evaluate((id: string) => {
                const el = document.getElementById(id) as HTMLInputElement | null;
                if (el && !el.checked) el.click();
              }, field.fieldId)
              .catch(() => {});
            filledFields.push(field);
          } else {
            unansweredFields.push(field);
            continue;
          }
        } else {
          unansweredFields.push(field);
          continue;
        }
      } catch (fillErr) {
        this.logger.warn(`Could not fill field '${field.fieldLabel}': ${(fillErr as Error).message}`);
        unansweredFields.push({ ...field, answer: null, personaFieldMapped: null });
      }

      await new Promise<void>((resolve) => setTimeout(resolve, PILOT_CONFIG.fieldFillDelayMs));
    }

    // Ashby-specific pass: fill Yes/No button pairs & "Start typing..." location autocompletes
    if (ats === 'ashby') {
      try {
        const yesNoGroups = await page.evaluate(() => {
          const results: Array<{ idx: number; label: string }> = [];
          const containers = Array.from(
            document.querySelectorAll<HTMLElement>('[class*="fieldEntry"], [class*="ashby-application-form-field-entry"], fieldset, div'),
          );
          let idx = 0;
          const seenButtons = new Set<HTMLElement>();
          for (const c of containers) {
            const btns = Array.from(c.querySelectorAll<HTMLButtonElement>('button')).filter((b) => {
              const t = (b.innerText || b.textContent || '').trim();
              return (t === 'Yes' || t === 'No') && !seenButtons.has(b);
            });
            if (btns.length !== 2) continue;
            const texts = btns.map((b) => (b.innerText || b.textContent || '').trim());
            if (!(texts.includes('Yes') && texts.includes('No'))) continue;
            const alreadySelected = btns.some(
              (b) =>
                b.getAttribute('aria-pressed') === 'true' ||
                b.getAttribute('aria-checked') === 'true' ||
                b.getAttribute('data-state') === 'checked' ||
                /active|selected/i.test(b.className),
            );
            btns.forEach((b) => seenButtons.add(b));
            if (alreadySelected) continue;
            const labelEl = c.querySelector('label, legend, [class*="label"]');
            const label = (labelEl?.textContent ?? '').replace(/\*+$/, '').trim();
            if (!label) continue;
            btns.forEach((b) => b.setAttribute('data-lunova-yn', String(idx)));
            results.push({ idx, label });
            idx++;
          }
          return results;
        });

        for (const g of yesNoGroups) {
          let resolved = this.answerResolverService.resolve({
            fieldId: `ashby_yn_${g.idx}`,
            fieldLabel: g.label,
            fieldType: FormFieldType.Radio,
            required: true,
            companyName: listing.companyName,
            profile,
          }).value;
          if (!resolved && this.oracleService.available) {
            const profileSummary = this.buildProfileSummary(profile.candidateProfileId);
            const map = await this.oracleService.batchAnswer(
              [{ fieldLabel: g.label, fieldType: 'RADIO', required: true, options: ['Yes', 'No'] }],
              { companyName: listing.companyName, jobTitle: listing.jobTitle, profileSummary },
            );
            resolved = map.get(g.label) ?? null;
          }
          if (!resolved) continue;
          const choice = /^yes/i.test(resolved.trim()) ? 'Yes' : /^no/i.test(resolved.trim()) ? 'No' : null;
          if (!choice) continue;
          const btn = page.locator(`button[data-lunova-yn="${g.idx}"]:has-text("${choice}")`).first();
          if (await btn.isVisible().catch(() => false)) {
            await btn.click({ timeout: 3000 }).catch(() => {});
            filledFields.push({
              fieldId: `ashby_yn_${g.idx}`,
              fieldLabel: g.label,
              fieldType: FormFieldType.Radio,
              required: true,
              answer: choice,
              personaFieldMapped: 'ashby:yesno',
            });
            this.logger.log(`Filled Ashby Yes/No [${g.label}] → ${choice}`);
          }
        }

        // Ashby Location autocomplete ("Start typing...")
        const locInputs = page.locator('input[placeholder*="Start typing" i], input[aria-label*="location" i]');
        const locCount = await locInputs.count();
        for (let i = 0; i < locCount; i++) {
          const inp = locInputs.nth(i);
          if (!(await inp.isVisible().catch(() => false))) continue;
          const cur = (await inp.inputValue().catch(() => '')).trim();
          if (cur) continue;
          await inp.click({ timeout: 2000 }).catch(() => {});
          await inp.fill('Redmond, WA').catch(() => {});
          await page.waitForTimeout(800);
          const firstOpt = page.locator('[role="option"], [class*="option"]').first();
          if (await firstOpt.isVisible().catch(() => false)) {
            await firstOpt.click({ timeout: 2000 }).catch(() => {});
            this.logger.log(`Filled Ashby location autocomplete [${i}] → Redmond, WA`);
          }
        }
      } catch (err) {
        this.logger.warn(`Ashby Yes/No & location pass warning: ${(err as Error).message}`);
      }
    }

    // Ashby datepicker pass: fill any visible required empty "Pick date..." inputs via click + fill + Enter
    if (ats === 'ashby') {
      try {
        const pickDates = page.locator('input[placeholder*="Pick date" i]');
        const count = await pickDates.count();
        for (let i = 0; i < count; i++) {
          const dp = pickDates.nth(i);
          const visible = await dp.isVisible().catch(() => false);
          const curVal = await dp.inputValue().catch(() => '');
          if (!visible || curVal.trim() !== '') continue;
          await dp.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
          await dp.click({ force: true, timeout: 2000 }).catch(() => {});
          await dp.fill('12/12/2026').catch(() => {});
          await dp.press('Enter').catch(() => {});
          await dp.press('Tab').catch(() => {});
          const afterFill = await dp.inputValue().catch(() => '');
          if (!afterFill.trim()) {
            await dp.click({ force: true, timeout: 2000 }).catch(() => {});
            await page.keyboard.type('12/12/2026', { delay: 30 }).catch(() => {});
            await page.keyboard.press('Enter').catch(() => {});
          }
          this.logger.log(`Filled Ashby datepicker [${i}] with 12/12/2026`);
        }
      } catch { /* non-fatal */ }
    }

    // Post-EEO conditional pass for Greenhouse:
    // Selecting Hispanic/Latino = No dynamically reveals "Please identify your race" after the initial scan.
    if (ats === 'greenhouse') {
      try {
        const raceCtrlId = await page.evaluate(() => {
          const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[required]'));
          for (const inp of inputs) {
            if (inp.value && inp.value.trim() !== '') continue;
            let container: HTMLElement | null = inp.parentElement;
            for (let d = 0; d < 6 && container && container !== document.body; d++) {
              const txt = (container.innerText || '').toLowerCase();
              if (txt.includes('identify your race')) {
                const ctrl = (container.querySelector('[class*="select__control"]') ?? container.querySelector('[class*="select__container"]')) as HTMLElement | null;
                if (ctrl) {
                  if (!ctrl.id) ctrl.id = '_lnv_cond_race_ctrl';
                  return ctrl.id;
                }
                break;
              }
              container = container.parentElement;
            }
          }
          return null;
        });
        if (raceCtrlId) {
          const ctrlLoc = page.locator(`#${raceCtrlId}`).first();
          await ctrlLoc.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
          await ctrlLoc.click({ force: true, timeout: 3000 });
          await page.waitForTimeout(400);
          const optionEls = page.locator('[role="option"]');
          const optTexts = await optionEls.allInnerTexts().catch(() => [] as string[]);
          const clean = optTexts.map((t) => t.trim()).filter((t) => t && !/^(select\.\.\.|--|choose)$/i.test(t));
          let chosen: string | null = null;
          let bestScore = -1;
          for (const opt of clean) {
            const ol = opt.toLowerCase();
            let s = 0;
            if (/^asian$/i.test(opt)) s = 100;
            else if (/south asian/i.test(ol)) s = 95;
            else if (/^asian\b/i.test(ol)) s = 90;
            else if (/east asian/i.test(ol)) s = 70;
            else if (ol.includes('asian')) s = 65;
            if (s > bestScore) { bestScore = s; chosen = opt; }
          }
          if (chosen && bestScore > 0) {
            await optionEls.filter({ hasText: chosen }).first().click({ force: true, timeout: 4000 });
            this.logger.log(`Filled conditional Greenhouse race field: ${chosen}`);
          } else {
            await page.keyboard.press('Escape').catch(() => {});
          }
        }
      } catch { /* non-fatal */ }
    }

    const collapsedUnanswered = this.collapseChoiceGroups(filledFields, unansweredFields);
    return { mappedFields, filledFields, unansweredFields: collapsedUnanswered };
  }

  /**
   * Drops unanswered checkbox/radio siblings when another option in the same group was already
   * selected, and collapses remaining unanswered sibling options into a single group question
   * with its parent label and valid choices list.
   */
  private collapseChoiceGroups(filledFields: FormField[], unansweredFields: FormField[]): FormField[] {
    const satisfiedKeys = new Set<string>();
    for (const f of filledFields) {
      if (f.fieldType !== FormFieldType.Checkbox && f.fieldType !== FormFieldType.Radio) continue;
      if (f.groupName) satisfiedKeys.add(`name:${f.groupName}`);
      if (f.groupLabel) satisfiedKeys.add(`lbl:${f.groupLabel}`);
    }

    const result: FormField[] = [];
    const grouped = new Map<string, FormField[]>();

    for (const f of unansweredFields) {
      if (f.fieldType !== FormFieldType.Checkbox && f.fieldType !== FormFieldType.Radio) {
        result.push(f);
        continue;
      }
      if ((f.groupName && satisfiedKeys.has(`name:${f.groupName}`)) || (f.groupLabel && satisfiedKeys.has(`lbl:${f.groupLabel}`))) {
        continue;
      }
      const key = (f.groupName && `name:${f.groupName}`) || (f.groupLabel && `lbl:${f.groupLabel}`) || `id:${f.fieldId}`;
      const list = grouped.get(key) ?? [];
      list.push(f);
      grouped.set(key, list);
    }

    for (const members of grouped.values()) {
      const first = members[0]!;
      const opts = Array.from(new Set(members.map((m) => m.fieldLabel.trim()).filter(Boolean)));
      result.push({
        ...first,
        fieldLabel: first.groupLabel || first.fieldLabel,
        required: members.some((m) => m.required),
        ...(opts.length > 1 || (first.groupLabel && opts.length > 0) ? { options: opts.slice(0, 25) } : {}),
      });
    }

    return result;
  }

  // ── ATS helpers (CareerOS approach) ──────────────────────────────────────

  private detectAts(
    url: string,
  ):
    | 'greenhouse'
    | 'lever'
    | 'ashby'
    | 'workday'
    | 'smartrecruiters'
    | 'icims'
    | 'jobvite'
    | 'recruitee'
    | 'jazzhr'
    | 'indeed'
    | 'rippling'
    | 'bamboohr'
    | 'gem'
    | 'workable'
    | 'pinpoint'
    | 'breezy'
    | 'teamtailor'
    | 'personio'
    | 'generic' {
    const u = url.toLowerCase();
    if (u.includes('greenhouse.io') || u.includes('gh_jid=')) return 'greenhouse';
    if (u.includes('lever.co')) return 'lever';
    if (u.includes('ashbyhq.com')) return 'ashby';
    if (u.includes('myworkdayjobs.com') || u.includes('myworkday.com')) return 'workday';
    if (u.includes('smartrecruiters.com')) return 'smartrecruiters';
    if (u.includes('icims.com')) return 'icims';
    if (u.includes('jobvite.com')) return 'jobvite';
    if (u.includes('recruitee.com')) return 'recruitee';
    if (u.includes('applytojob.com') || u.includes('jazz.co')) return 'jazzhr';
    if (u.includes('indeed.com')) return 'indeed';
    if (u.includes('ats.rippling.com') || u.includes('rippling.com/jobs')) return 'rippling';
    if (u.includes('bamboohr.com')) return 'bamboohr';
    if (u.includes('jobs.gem.com')) return 'gem';
    if (u.includes('workable.com')) return 'workable';
    if (u.includes('pinpointhq.com')) return 'pinpoint';
    if (u.includes('breezy.hr')) return 'breezy';
    if (u.includes('teamtailor.com')) return 'teamtailor';
    if (u.includes('personio.de') || u.includes('personio.com')) return 'personio';
    return 'generic';
  }

  private async preFillSelectors(
    page: Page,
    mappings: Array<[string, string]>,
    requireVisible = false,
  ): Promise<void> {
    for (const [sel, val] of mappings) {
      if (!val) continue;
      try {
        if (requireVisible && !(await page.locator(sel).first().isVisible({ timeout: 1000 }).catch(() => false))) {
          continue;
        }
        await this.reactFill(page, sel, val);
      } catch {
        /* ignore missing field */
      }
    }
  }

  private async preFillResumeInput(
    page: Page,
    selector: string,
    absoluteResumePath: string | null,
    resumeReady: boolean,
  ): Promise<void> {
    if (!resumeReady || !absoluteResumePath) return;
    try {
      await page.locator(selector).first().setInputFiles(absoluteResumePath, { noWaitAfter: true });
    } catch {
      /* ignore if missing */
    }
  }

  // Fill using Playwright fill() PLUS React native-setter synthetic events.
  // React-controlled inputs (Greenhouse, Ashby, Workday) ignore DOM mutations unless
  // the native input value setter is called — same technique as CareerOS.
  private async reactFill(page: Page, selector: string, value: string): Promise<void> {
    try {
      const loc = page.locator(selector).first();
      if (await loc.isVisible({ timeout: 2000 }).catch(() => false)) {
        await loc.fill(value);
      }
    } catch { /* element gone or hidden */ }
    await page.evaluate(({ sel, val }: { sel: string; val: string }) => {
      const el = document.querySelector(sel) as HTMLInputElement | HTMLTextAreaElement | null;
      if (!el) return;
      const isTextarea = el instanceof HTMLTextAreaElement;
      const proto = isTextarea ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
    }, { sel: selector.split(',')[0].trim(), val: value }).catch(() => {});
  }

  // ATS-specific pre-fill using known stable selectors (name attrs, fixed IDs).
  // Runs before the generic label scanner so ATS forms always get profile data
  // even when their forms have no label[for] associations.
  private async atsPreFill(
    page: Page,
    ats: string,
    profile: ReturnType<PersonaService['getProfileById']>,
    absoluteResumePath: string | null,
    resumeReady: boolean,
    earlyResumeUploaded = false,
  ): Promise<void> {
    const fullName = `${profile.firstName} ${profile.lastName}`.trim();
    const portfolioOrGithub = profile.personalWebsiteUrl ?? profile.githubProfileUrl ?? '';

    if (ats === 'greenhouse') {
      await this.preFillSelectors(page, [
        ['#first_name, input[name="job_application[first_name]"]', profile.firstName ?? ''],
        ['#last_name, input[name="job_application[last_name]"]', profile.lastName ?? ''],
        ['#email, input[name="job_application[email]"]', profile.emailAddress ?? ''],
        ['#phone, input[name="job_application[phone]"]', profile.phoneNumber ?? ''],
        ['#linkedin_profile, input[id*="linkedin"]', profile.linkedInProfileUrl ?? ''],
        ['#website, input[id*="website"], input[id*="portfolio"]', portfolioOrGithub],
      ]);
      await this.preFillResumeInput(page, '#resume, input[type="file"]', absoluteResumePath, resumeReady);
    } else if (ats === 'lever') {
      await this.preFillSelectors(page, [
        ['input[name="name"]', fullName],
        ['input[name="email"]', profile.emailAddress ?? ''],
        ['input[name="phone"]', profile.phoneNumber ?? ''],
        ['input[name="org"]', 'Microsoft'],
        ['input[name="urls[LinkedIn]"]', profile.linkedInProfileUrl ?? ''],
        ['input[name="urls[Portfolio]"], input[name="urls[Website]"]', portfolioOrGithub],
        ['input[name="urls[GitHub]"]', profile.githubProfileUrl ?? ''],
      ]);
      await this.preFillResumeInput(page, '#resume, input[type="file"]', absoluteResumePath, resumeReady);
      // Auto-check Lever consent/authorization checkboxes (lever_adapter.py:66–76)
      await page.evaluate(() => {
        document.querySelectorAll<HTMLInputElement>('.application-question input[type="checkbox"], input[type="checkbox"]').forEach((cb) => {
          const lbl = (cb.closest('label')?.innerText ?? cb.getAttribute('aria-label') ?? '').toLowerCase();
          if (/authorized|consent|agree|work in the/i.test(lbl) && !cb.checked) cb.click();
        });
      }).catch(() => {});
    } else if (ats === 'ashby') {
      await this.preFillSelectors(
        page,
        [
          ['input[aria-label*="full name" i]', fullName],
          ['input[aria-label*="first name" i]', profile.firstName],
          ['input[aria-label*="last name" i]', profile.lastName],
          ['input[aria-label*="email" i], input[type="email"]', profile.emailAddress ?? ''],
          ['input[aria-label*="phone" i], input[type="tel"]', profile.phoneNumber ?? ''],
          ['input[aria-label*="linkedin" i]', profile.linkedInProfileUrl ?? ''],
          ['input[aria-label*="website" i], input[aria-label*="portfolio" i]', portfolioOrGithub],
        ],
        true,
      );
      if (!earlyResumeUploaded) {
        await this.preFillResumeInput(page, 'input[type="file"]', absoluteResumePath, resumeReady);
      }
    } else if (ats === 'smartrecruiters') {
      await this.preFillSelectors(
        page,
        [
          ['input[name*="firstName" i], input[data-test="first-name"]', profile.firstName ?? ''],
          ['input[name*="lastName" i], input[data-test="last-name"]', profile.lastName ?? ''],
          ['input[name*="email" i], input[type="email"]', profile.emailAddress ?? ''],
          ['input[name*="phone" i], input[type="tel"]', profile.phoneNumber ?? ''],
          ['input[name*="linkedin" i]', profile.linkedInProfileUrl ?? ''],
          ['input[name*="website" i], input[name*="portfolio" i]', portfolioOrGithub],
        ],
        true,
      );
      await this.preFillResumeInput(page, 'input[type="file"]', absoluteResumePath, resumeReady);
    } else if (ats === 'recruitee') {
      await this.preFillSelectors(
        page,
        [
          ['input[name="candidate[name]"], input[name="name"]', fullName],
          ['input[name="candidate[email]"], input[type="email"]', profile.emailAddress ?? ''],
          ['input[name="candidate[phone]"], input[type="tel"]', profile.phoneNumber ?? ''],
          ['input[name*="linkedin" i]', profile.linkedInProfileUrl ?? ''],
          ['input[name*="website" i], input[name*="portfolio" i]', portfolioOrGithub],
        ],
        true,
      );
      await this.preFillResumeInput(page, 'input[type="file"]', absoluteResumePath, resumeReady);
    } else if (ats === 'workday') {
      await this.preFillSelectors(
        page,
        [
          ['input[data-automation-id="legalNameSection_firstName"]', profile.firstName ?? ''],
          ['input[data-automation-id="legalNameSection_lastName"]', profile.lastName ?? ''],
          ['input[data-automation-id="email"], input[type="email"]', profile.emailAddress ?? ''],
          ['input[data-automation-id="phone-number"]', profile.phoneNumber ?? ''],
          ['input[data-automation-id="addressSection_city"]', profile.locationCity ?? ''],
          ['input[data-automation-id="linkedinQuestion"]', profile.linkedInProfileUrl ?? ''],
        ],
        true,
      );
      await this.preFillResumeInput(
        page,
        'input[data-automation-id="file-upload-input-ref"], input[type="file"]',
        absoluteResumePath,
        resumeReady,
      );
    } else if (ats === 'icims') {
      const targetFrame =
        page.frames().find((f) => /icims/i.test(f.url()) && f !== page.mainFrame()) ?? page.mainFrame();
      const icimsMappings: Array<[string, string]> = [
        ['input[id*="FirstName" i], input[name*="FirstName" i]', profile.firstName ?? ''],
        ['input[id*="LastName" i], input[name*="LastName" i]', profile.lastName ?? ''],
        ['input[id*="Email" i], input[type="email"]', profile.emailAddress ?? ''],
        ['input[id*="Phone" i], input[type="tel"]', profile.phoneNumber ?? ''],
      ];
      for (const [sel, val] of icimsMappings) {
        if (!val) continue;
        try {
          const loc = targetFrame.locator(sel).first();
          if (await loc.isVisible({ timeout: 1000 }).catch(() => false)) {
            await loc.fill(val);
          }
        } catch { /* ignore */ }
      }
      if (resumeReady && absoluteResumePath) {
        await targetFrame.locator('input[type="file"]').first().setInputFiles(absoluteResumePath, { noWaitAfter: true }).catch(() => {});
      }
    } else if (ats === 'jobvite') {
      await this.preFillSelectors(
        page,
        [
          ['input[name*="firstName" i], input[id*="firstName" i]', profile.firstName ?? ''],
          ['input[name*="lastName" i], input[id*="lastName" i]', profile.lastName ?? ''],
          ['input[name*="email" i], input[type="email"]', profile.emailAddress ?? ''],
          ['input[name*="phone" i], input[type="tel"]', profile.phoneNumber ?? ''],
          ['input[name*="linkedin" i]', profile.linkedInProfileUrl ?? ''],
          ['input[name*="website" i], input[name*="portfolio" i]', portfolioOrGithub],
        ],
        true,
      );
      await this.preFillResumeInput(page, 'input[type="file"]', absoluteResumePath, resumeReady);
    } else if (ats === 'jazzhr') {
      await this.preFillSelectors(page, [
        ['#resumator-firstname-value, input[name="first_name"]', profile.firstName ?? ''],
        ['#resumator-lastname-value, input[name="last_name"]', profile.lastName ?? ''],
        ['#resumator-email-value, input[name="email"]', profile.emailAddress ?? ''],
        ['#resumator-phone-value, input[name="phone"]', profile.phoneNumber ?? ''],
        ['#resumator-linkedin-value, input[name*="linkedin" i]', profile.linkedInProfileUrl ?? ''],
        ['#resumator-website-value, input[name*="website" i]', portfolioOrGithub],
      ]);
      await this.preFillResumeInput(page, '#resumator-resume-value, input[type="file"]', absoluteResumePath, resumeReady);
    } else if (ats === 'rippling' || ats === 'bamboohr' || ats === 'gem' || ats === 'workable' || ats === 'teamtailor' || ats === 'personio') {
      await this.preFillSelectors(
        page,
        [
          ['input[name*="first_name" i], input[name*="firstName" i], input[id*="first_name" i], input[id*="firstName" i], input[aria-label*="first name" i]', profile.firstName ?? ''],
          ['input[name*="last_name" i], input[name*="lastName" i], input[id*="last_name" i], input[id*="lastName" i], input[aria-label*="last name" i]', profile.lastName ?? ''],
          ['input[name="name"], input[name*="full_name" i], input[name*="fullName" i], input[aria-label*="full name" i]', fullName],
          ['input[name*="email" i], input[type="email"], input[aria-label*="email" i]', profile.emailAddress ?? ''],
          ['input[name*="phone" i], input[type="tel"], input[aria-label*="phone" i]', profile.phoneNumber ?? ''],
          ['input[name*="linkedin" i], input[aria-label*="linkedin" i]', profile.linkedInProfileUrl ?? ''],
          ['input[name*="website" i], input[name*="portfolio" i], input[aria-label*="website" i]', portfolioOrGithub],
        ],
        true,
      );
      await this.preFillResumeInput(page, 'input[type="file"]', absoluteResumePath, resumeReady);
    } else if (ats === 'indeed') {
      const hasWall = await page
        .evaluate(() => {
          const txt = document.body?.innerText?.toLowerCase() ?? '';
          return (
            txt.includes('sign in') ||
            txt.includes('verify you are human') ||
            txt.includes('cloudflare') ||
            !!document.querySelector('iframe[src*="turnstile"], iframe[src*="captcha"]')
          );
        })
        .catch(() => false);
      if (hasWall) {
        this.logger.warn('Indeed login/verification gate detected — leaving application for manual review');
      }
    }
  }

  private failRun(run: PilotRun, err: Error, startedAtUtc: Date): PilotRun {
    const completedAtUtc = new Date();
    const failedRun: PilotRun = {
      ...run,
      status: PilotRunStatus.Failed,
      completedAtUtc,
      durationMs: completedAtUtc.getTime() - startedAtUtc.getTime(),
      errorMessage: err.message,
    };
    this.pilotRepository.saveRun(failedRun);
    this.logger.error(`${run.mode} ${run.pilotRunId} failed: ${err.message}`);
    return failedRun;
  }
}
