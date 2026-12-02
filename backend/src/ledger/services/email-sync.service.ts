import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ImapFlow } from 'imapflow';
import { DatabaseService } from '../../database/database.service';
import { SettingsService } from '../../settings/settings.service';
import { ApplicationLifecycleStage } from '../enums/ledger.enums';
import { LedgerService } from './ledger.service';

export interface EmailSyncResult {
  syncedAtUtc: string;
  scannedEmails: number;
  newManualLogged: number;
  autoConfirmed: number;
  downgradedUnconfirmed: number;
  stagesUpdated: number;
  skippedDuplicates: number;
  error: string | null;
}

export interface EmailSyncStatus {
  configured: boolean;
  syncing: boolean;
  autoSyncIntervalMinutes: number;
  lastSyncedAtUtc: string | null;
  lastResult: EmailSyncResult | null;
  totalProcessedEmails: number;
}

interface ParsedApplicationEmail {
  companyName: string;
  jobTitle: string;
  sourcePlatform: string;
  stage: ApplicationLifecycleStage;
  appliedAtUtc: Date;
}

interface PersistedEmailSyncState {
  processedMessageIds: string[];
  lastSyncedAtUtc: string | null;
  lastResult: EmailSyncResult | null;
}

const EMAIL_SYNC_SETTINGS_KEY = 'email_sync_state';

const ATS_WRAPPER_DOMAINS = new Set([
  'greenhouse.io',
  'greenhouse-mail.io',
  'lever.co',
  'hire.lever.co',
  'ashbyhq.com',
  'myworkday.com',
  'myworkdayjobs.com',
  'smartrecruiters.com',
  'icims.com',
  'bamboohr.com',
  'workablemail.com',
  'jobvite.com',
  'linkedin.com',
  'indeed.com',
  'wellfound.com',
  'handshake.com',
  'gmail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
]);

@Injectable()
export class EmailSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailSyncService.name);
  private processedIds = new Set<string>();
  private lastSyncedAtUtc: string | null = null;
  private lastResult: EmailSyncResult | null = null;
  private syncing = false;
  private timer: NodeJS.Timeout | null = null;
  private readonly autoIntervalMinutes = 10;

  constructor(
    private readonly ledgerService: LedgerService,
    private readonly dbService: DatabaseService,
    private readonly settingsService: SettingsService,
  ) {}

  onModuleInit(): void {
    this.loadState();
    // Auto-poll inbox every 10 minutes in the background when credentials exist
    if (this.isConfigured()) {
      this.timer = setInterval(() => {
        void this.syncInbox({ lookbackDays: 3 }).catch(() => {});
      }, this.autoIntervalMinutes * 60 * 1000);
    }
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private getCredentials(): { user: string; pass: string } {
    const gmail = this.settingsService.getResolvedSettings().gmail;
    return {
      user: gmail.user,
      pass: gmail.appPassword,
    };
  }

  private isConfigured(): boolean {
    const { user, pass } = this.getCredentials();
    return Boolean(user && pass);
  }

  getStatus(): EmailSyncStatus {
    return {
      configured: this.isConfigured(),
      syncing: this.syncing,
      autoSyncIntervalMinutes: this.autoIntervalMinutes,
      lastSyncedAtUtc: this.lastSyncedAtUtc,
      lastResult: this.lastResult,
      totalProcessedEmails: this.processedIds.size,
    };
  }

  async syncInbox(options?: {
    candidateProfileId?: string;
    lookbackDays?: number;
    reconcileUnconfirmed?: boolean;
  }): Promise<EmailSyncResult> {
    if (this.syncing && this.lastResult) {
      return this.lastResult;
    }

    const { user, pass } = this.getCredentials();
    if (!user || !pass) {
      const result: EmailSyncResult = {
        syncedAtUtc: new Date().toISOString(),
        scannedEmails: 0,
        newManualLogged: 0,
        autoConfirmed: 0,
        downgradedUnconfirmed: 0,
        stagesUpdated: 0,
        skippedDuplicates: 0,
        error: 'Set your Gmail address and App Password in Settings to enable automatic email tracking.',
      };
      this.lastResult = result;
      return result;
    }

    this.syncing = true;
    const lookbackDays = Math.min(60, Math.max(1, options?.lookbackDays ?? 14));
    const sinceDate = new Date(Date.now() - lookbackDays * 24 * 60 * 60 * 1000);
    const reconcileUnconfirmed = options?.reconcileUnconfirmed !== false;

    // Resolve candidateProfileId from explicit input or existing ledger entries
    const existingEntries = this.ledgerService.listEntries();
    const profileId =
      options?.candidateProfileId ||
      existingEntries[0]?.candidateProfileId ||
      'default-profile';

    let scannedEmails = 0;
    let newManualLogged = 0;
    let autoConfirmed = 0;
    let downgradedUnconfirmed = 0;
    let stagesUpdated = 0;
    let skippedDuplicates = 0;
    const seenConfirmations: Array<{ uid: number; parsed: ParsedApplicationEmail; subject: string }> = [];

    const client = new ImapFlow({
      host: 'imap.gmail.com',
      port: 993,
      secure: true,
      auth: { user, pass },
      logger: false,
    });
    // Prevent unhandled 'error' events on socket ECONNRESET from crashing the daemon
    client.on('error', (err) => {
      this.logger.warn(`ImapFlow socket error: ${(err as Error).message ?? err}`);
    });

    try {
      await client.connect();
      const lock = await client.getMailboxLock('INBOX');
      try {
        const uids = await client.search({ since: sinceDate }, { uid: true });
        const recentUids = Array.isArray(uids) ? uids.slice(-1500) : [];

        if (recentUids.length > 0) {
          for await (const msg of client.fetch(
            recentUids,
            {
              uid: true,
              envelope: true,
              source: false,
              bodyStructure: false,
            },
            { uid: true },
          )) {
            scannedEmails++;
            const env = msg.envelope;
            if (!env) continue;

            const messageId = env.messageId || `uid_${msg.uid}`;
            const subject = env.subject ?? '';
            const fromObj = env.from?.[0];
            const fromName = fromObj?.name ?? '';
            const fromAddress = fromObj?.address ?? '';
            const emailDate = env.date ? new Date(env.date) : new Date();

            const parsed = this.classifyEmail(subject, fromName, fromAddress, emailDate);
            if (parsed) {
              seenConfirmations.push({ uid: msg.uid, parsed, subject });
            }

            if (this.processedIds.has(messageId)) {
              skippedDuplicates++;
              continue;
            }
            if (!parsed) continue;

            // Mark processed so we don't re-process on subsequent syncs
            this.processedIds.add(messageId);

            // Check if we already have an entry for this company + role or an Autopilot
            // submission to the same company within ±48h (so Autopilot confirmation emails
            // NEVER get misclassified as Manual applications!).
            const currentEntries = this.ledgerService.listEntries(profileId);
            const isLinkedInManual = parsed.sourcePlatform === 'LinkedIn';
            const matched = this.findMatchingEntry(
              currentEntries,
              parsed.companyName,
              parsed.jobTitle,
              parsed.appliedAtUtc,
              isLinkedInManual,
            );

            if (matched) {
              const isAutopilotEntry = matched.applicationOrigin !== 'MANUAL';
              const isConfirmationEmail =
                parsed.stage === ApplicationLifecycleStage.Submitted ||
                parsed.stage === ApplicationLifecycleStage.AcknowledgedByEmployer;

              // If this email confirms an Unconfirmed/Submitted Autopilot application, upgrade it!
              if (isAutopilotEntry && isConfirmationEmail) {
                const targetStage =
                  matched.currentLifecycleStage === ApplicationLifecycleStage.SubmissionUnknown ||
                  matched.currentLifecycleStage === ApplicationLifecycleStage.Queued ||
                  matched.currentLifecycleStage === ApplicationLifecycleStage.Applying
                    ? ApplicationLifecycleStage.Submitted
                    : matched.currentLifecycleStage === ApplicationLifecycleStage.Submitted
                      ? ApplicationLifecycleStage.AcknowledgedByEmployer
                      : matched.currentLifecycleStage;

                if (targetStage !== matched.currentLifecycleStage) {
                  this.ledgerService.updateStage(matched.applicationTrackerEntryId, {
                    newLifecycleStage: targetStage,
                    note: `Auto-confirmed from email: "${subject.slice(0, 100)}"`,
                  });
                  autoConfirmed++;
                } else {
                  skippedDuplicates++;
                }
              } else if (this.shouldAdvanceStage(matched.currentLifecycleStage, parsed.stage)) {
                this.ledgerService.updateStage(matched.applicationTrackerEntryId, {
                  newLifecycleStage: parsed.stage,
                  note: `Auto-updated from email: "${subject.slice(0, 100)}"`,
                });
                stagesUpdated++;
              } else {
                skippedDuplicates++;
              }
            } else {
              // Only create a brand-new MANUAL entry for application confirmations or interviews
              if (
                parsed.stage === ApplicationLifecycleStage.Submitted ||
                parsed.stage === ApplicationLifecycleStage.AcknowledgedByEmployer ||
                parsed.stage === ApplicationLifecycleStage.InterviewScheduled
              ) {
                try {
                  this.ledgerService.createEntry({
                    candidateProfileId: profileId,
                    companyName: parsed.companyName,
                    jobTitle: parsed.jobTitle,
                    applyUrl: '',
                    pilotRunId: null,
                    applicationOrigin: 'MANUAL',
                    sourcePlatform: parsed.sourcePlatform,
                    notes: `Auto-detected from email: "${subject.slice(0, 120)}"`,
                    initialStage:
                      parsed.stage === ApplicationLifecycleStage.AcknowledgedByEmployer
                        ? ApplicationLifecycleStage.Submitted
                        : parsed.stage,
                    appliedAtUtc: parsed.appliedAtUtc,
                  });
                  newManualLogged++;
                } catch {
                  skippedDuplicates++;
                }
              }
            }
          }
        }
      } finally {
        lock.release();
      }

      await client.logout().catch(() => {});

      // Strict 1-to-1 Reconciliation Pass:
      // Every confirmed AUTOPILOT entry within the lookback window must map to its own unique
      // Gmail thank-you / confirmation email UID. If no unique email exists, mark SubmissionUnknown.
      if (reconcileUnconfirmed && scannedEmails > 0) {
        const THREE_DAYS_MS = 72 * 60 * 60 * 1000;
        const THIRTY_MIN_MS = 30 * 60 * 1000;
        const nowMs = Date.now();
        const sinceMs = sinceDate.getTime();
        const allProfileEntries = this.ledgerService.listEntries(profileId);
        const usedEmailUids = new Set<number>();

        const findBestUnusedConfirmation = (
          entry: (typeof allProfileEntries)[number],
        ): { uid: number; subject: string } | null => {
          const entryComp = this.normalizeCompanyKey(entry.companyName);
          if (!entryComp) return null;
          const entryTitle = entry.jobTitle.toLowerCase();
          const entryTs = new Date(
            entry.submitAttemptedAtUtc ?? entry.createdAtUtc,
          ).getTime();

          let best: { uid: number; subject: string; score: number } | null = null;
          for (const item of seenConfirmations) {
            if (usedEmailUids.has(item.uid)) continue;
            if (
              item.parsed.stage !== ApplicationLifecycleStage.Submitted &&
              item.parsed.stage !== ApplicationLifecycleStage.AcknowledgedByEmployer
            ) {
              continue;
            }
            const confComp = this.normalizeCompanyKey(item.parsed.companyName);
            if (!confComp) continue;
            const compMatches =
              entryComp === confComp || entryComp.includes(confComp) || confComp.includes(entryComp);
            if (!compMatches) continue;

            const timeDiff = Math.abs(item.parsed.appliedAtUtc.getTime() - entryTs);
            if (timeDiff > THREE_DAYS_MS) continue;

            const emailTitle = item.parsed.jobTitle.toLowerCase();
            const titleOverlap =
              entryTitle && emailTitle && (entryTitle.includes(emailTitle) || emailTitle.includes(entryTitle))
                ? 1000
                : 0;
            const score = titleOverlap - timeDiff / 60_000;
            if (!best || score > best.score) {
              best = { uid: item.uid, subject: item.subject, score };
            }
          }
          return best ? { uid: best.uid, subject: best.subject } : null;
        };

        // Reserve email UIDs already matched to MANUAL entries so Autopilot never steals them
        for (const entry of allProfileEntries) {
          if (entry.applicationOrigin !== 'MANUAL') continue;
          const conf = findBestUnusedConfirmation(entry);
          if (conf) usedEmailUids.add(conf.uid);
        }

        const autopilotEntries = allProfileEntries
          .filter((e) => {
            if (e.applicationOrigin === 'MANUAL') return false;
            return (
              e.currentLifecycleStage === ApplicationLifecycleStage.Submitted ||
              e.currentLifecycleStage === ApplicationLifecycleStage.AcknowledgedByEmployer ||
              e.currentLifecycleStage === ApplicationLifecycleStage.SubmissionUnknown
            );
          })
          .sort((a, b) => new Date(a.createdAtUtc).getTime() - new Date(b.createdAtUtc).getTime());

        for (const entry of autopilotEntries) {
          const entryTs = new Date(
            entry.submitAttemptedAtUtc ?? entry.createdAtUtc,
          ).getTime();

          const conf = findBestUnusedConfirmation(entry);
          if (conf) {
            usedEmailUids.add(conf.uid);
            if (entry.currentLifecycleStage === ApplicationLifecycleStage.SubmissionUnknown) {
              this.ledgerService.updateStage(entry.applicationTrackerEntryId, {
                newLifecycleStage: ApplicationLifecycleStage.Submitted,
                note: `Auto-confirmed from thank-you email [uid=${conf.uid}]: "${conf.subject.slice(0, 90)}"`,
              });
              autoConfirmed++;
            }
          } else if (
            (entry.currentLifecycleStage === ApplicationLifecycleStage.Submitted ||
              entry.currentLifecycleStage === ApplicationLifecycleStage.AcknowledgedByEmployer) &&
            entryTs >= sinceMs &&
            nowMs - entryTs > THIRTY_MIN_MS
          ) {
            this.ledgerService.updateStage(entry.applicationTrackerEntryId, {
              newLifecycleStage: ApplicationLifecycleStage.SubmissionUnknown,
              note: 'No unique thank-you confirmation email in Gmail — marked not applied (Not Confirmed)',
            });
            downgradedUnconfirmed++;
          }
        }
      }

      const result: EmailSyncResult = {
        syncedAtUtc: new Date().toISOString(),
        scannedEmails,
        newManualLogged,
        autoConfirmed,
        downgradedUnconfirmed,
        stagesUpdated,
        skippedDuplicates,
        error: null,
      };
      this.lastSyncedAtUtc = result.syncedAtUtc;
      this.lastResult = result;
      this.saveState();
      this.logger.log(
        `Email sync complete: scanned=${scannedEmails}, newManual=${newManualLogged}, autoConfirmed=${autoConfirmed}, downgradedUnconfirmed=${downgradedUnconfirmed}, stagesUpdated=${stagesUpdated}`,
      );
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Email sync failed: ${message}`);
      const result: EmailSyncResult = {
        syncedAtUtc: new Date().toISOString(),
        scannedEmails,
        newManualLogged,
        autoConfirmed,
        downgradedUnconfirmed,
        stagesUpdated,
        skippedDuplicates,
        error: message,
      };
      this.lastResult = result;
      return result;
    } finally {
      this.syncing = false;
    }
  }

  // ── Email classification & extraction ─────────────────────────────────────

  private classifyEmail(
    subjectRaw: string,
    fromNameRaw: string,
    fromAddressRaw: string,
    date: Date,
  ): ParsedApplicationEmail | null {
    const subject = subjectRaw.trim();
    const subjLower = subject.toLowerCase();
    const fromLower = `${fromNameRaw} ${fromAddressRaw}`.toLowerCase();

    // Ignore security code / OTP / job alert digest emails
    if (
      /security code|verification code|verify your email|job alert|jobs you might like|new jobs for|recommended jobs|top jobs/i.test(
        subject,
      )
    ) {
      return null;
    }

    // 1. LinkedIn confirmation emails:
    //    "Your application was sent to Google"
    //    "Alex, your application was sent to Google"
    const liSent = subject.match(/application was sent to\s+(.+?)(?:\s+for\s+(.+))?$/i);
    if (liSent) {
      return {
        companyName: this.cleanCompany(liSent[1]),
        jobTitle: this.cleanRole(liSent[2]) || 'Role (via LinkedIn)',
        sourcePlatform: 'LinkedIn',
        stage: ApplicationLifecycleStage.Submitted,
        appliedAtUtc: date,
      };
    }

    //    "You applied for Software Engineer at Google"
    const appliedForAt = subject.match(/(?:you\s+)?applied\s+(?:for|to)\s+(.+?)\s+at\s+(.+?)$/i);
    if (appliedForAt) {
      return {
        companyName: this.cleanCompany(appliedForAt[2]),
        jobTitle: this.cleanRole(appliedForAt[1]) || 'Software Engineer',
        sourcePlatform: fromLower.includes('linkedin') ? 'LinkedIn' : 'Email Sync',
        stage: ApplicationLifecycleStage.Submitted,
        appliedAtUtc: date,
      };
    }

    // 2. Interview / assessment invitations (ignore automated AI-led interviews)
    const isInterview =
      /\b(interview invitation|schedule (?:an?|your) interview|phone screen|technical screen|coding (?:challenge|assessment)|hackerrank|codesignal|next steps? with|invitation to interview)\b/i.test(
        subject,
      ) && !/\bai[-\s]?led interview\b/i.test(subject);
    if (isInterview) {
      const company = this.inferCompany(subject, fromNameRaw, fromAddressRaw);
      if (!company) return null;
      return {
        companyName: company,
        jobTitle: this.inferRoleFromSubject(subject) || 'Interview Stage',
        sourcePlatform: 'Email Sync',
        stage: ApplicationLifecycleStage.InterviewScheduled,
        appliedAtUtc: date,
      };
    }

    // 3. Rejection / status update emails
    const isRejection =
      /\b(update on your application|regarding your application|your application (?:to|with|at))\b/i.test(subject) &&
      /\b(unfortunately|not moving forward|other candidates|update|status)\b/i.test(subjLower);
    if (isRejection && /\b(unfortunately|not moving forward|other candidates)\b/i.test(subjLower)) {
      const company = this.inferCompany(subject, fromNameRaw, fromAddressRaw);
      if (!company) return null;
      return {
        companyName: company,
        jobTitle: this.inferRoleFromSubject(subject) || 'Application',
        sourcePlatform: 'Email Sync',
        stage: ApplicationLifecycleStage.Rejected,
        appliedAtUtc: date,
      };
    }

    // 4. General application received / thank you for applying emails
    const isConfirmation =
      /\b(thank(?:s| you) for (?:applying|your application|your interest)|we(?:['’]ve| have)? received your application|application (?:received|confirmation|submitted)|we got your application|your application (?:to|for|with) .+? (?:has been|was) received)\b/i.test(
        subject,
      );
    if (isConfirmation) {
      const company = this.inferCompany(subject, fromNameRaw, fromAddressRaw);
      if (!company) return null;
      return {
        companyName: company,
        jobTitle: this.inferRoleFromSubject(subject) || 'Role (Email Detected)',
        sourcePlatform: fromLower.includes('linkedin') ? 'LinkedIn' : 'Company Site',
        stage: ApplicationLifecycleStage.Submitted,
        appliedAtUtc: date,
      };
    }

    return null;
  }

  private inferCompany(subject: string, fromName: string, fromAddress: string): string | null {
    // Try patterns in subject: "... to Google", "... at Stripe", "... with Databricks", "... joining Reddit"
    const subjMatch = subject.match(
      /(?:applying\s+(?:to|at|with)|application\s+(?:to|at|with)|interest\s+in\s+(?:joining\s+)?|next steps?\s+with|\bat\s+)([A-Z0-9][A-Za-z0-9&.,'\-\s]{1,36}?)(?:\s*[-–|!:,]|\s+for\b|\s+as\b|$)/i,
    );
    if (subjMatch?.[1]) {
      const cleaned = this.cleanCompany(subjMatch[1]);
      if (cleaned.length >= 2) return cleaned;
    }

    // Try sender display name (strip "Careers", "Recruiting", "Talent", "Jobs", "Team")
    if (fromName) {
      const cleanedName = fromName
        .replace(/["'<>]/g, '')
        .replace(/\b(careers?|recruiting|recruitment|talent(?:\s+acquisition)?|hiring|jobs?|team|no-?reply|notifications?)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanedName.length >= 2 && !/greenhouse|lever|workday|ashby|icims|linkedin/i.test(cleanedName)) {
        return this.cleanCompany(cleanedName);
      }
    }

    // Fallback to sender domain if not a generic ATS/email provider
    const domainMatch = fromAddress.match(/@([a-z0-9.-]+)$/i);
    if (domainMatch?.[1]) {
      const fullDomain = domainMatch[1].toLowerCase();
      const parts = fullDomain.split('.');
      const rootDomain = parts.length >= 2 ? parts.slice(-2).join('.') : fullDomain;
      if (!ATS_WRAPPER_DOMAINS.has(fullDomain) && !ATS_WRAPPER_DOMAINS.has(rootDomain)) {
        const brand = parts[parts.length - 2] ?? '';
        if (brand.length >= 2) {
          return brand.charAt(0).toUpperCase() + brand.slice(1);
        }
      }
    }

    return null;
  }

  private inferRoleFromSubject(subject: string): string | null {
    const m = subject.match(
      /(?:for\s+(?:the\s+)?|position[:\s]+|role[:\s]+)([A-Za-z0-9][A-Za-z0-9\s/.,()\-+#]{2,60}?)(?:\s+(?:at|with|position|role)\b|\s*[-–|!]|$)/i,
    );
    if (m?.[1]) return this.cleanRole(m[1]);
    return null;
  }

  private cleanCompany(raw: string): string {
    return raw
      .replace(/[!.,:;]+$/, '')
      .replace(/\b(inc\.?|llc\.?|corp\.?|ltd\.?|careers?|recruiting)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private cleanRole(raw?: string): string {
    if (!raw) return '';
    return raw.replace(/[!.,:;]+$/, '').replace(/\s+/g, ' ').trim();
  }

  private normalizeCompanyKey(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\b(inc|llc|corp|corporation|ltd|labs|technologies|technology|hq|group|co)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private findMatchingEntry(
    entries: ReturnType<LedgerService['listEntries']>,
    companyName: string,
    jobTitle: string,
    emailDate: Date,
    isLinkedInManual: boolean,
  ) {
    const compNorm = this.normalizeCompanyKey(companyName);
    const titleNorm = jobTitle.toLowerCase();
    const emailMs = emailDate.getTime();
    const TWO_DAYS_MS = 48 * 60 * 60 * 1000;

    const companiesMatch = (entryCompany: string): boolean => {
      const ec = this.normalizeCompanyKey(entryCompany);
      if (!ec || !compNorm) return false;
      return ec === compNorm || ec.includes(compNorm) || compNorm.includes(ec);
    };

    // 1. Exact company + overlapping role match (any origin)
    const byBoth = entries.find((e) => {
      if (!companiesMatch(e.companyName)) return false;
      const et = e.jobTitle.toLowerCase();
      return et.includes(titleNorm) || titleNorm.includes(et);
    });
    if (byBoth) return byBoth;

    // 2. Autopilot ±48h guard: if Autopilot applied to this company within 48h of this
    //    confirmation email, treat it as confirming the Autopilot entry — NOT a new Manual app!
    //    (Skip this guard for LinkedIn Easy Apply emails, since Autopilot never applies on LinkedIn.)
    if (!isLinkedInManual) {
      const recentAutopilot = entries
        .filter((e) => {
          if (e.applicationOrigin === 'MANUAL') return false;
          if (!companiesMatch(e.companyName)) return false;
          const ts = new Date(
            e.applicationSubmittedAtUtc ?? e.submitAttemptedAtUtc ?? e.createdAtUtc,
          ).getTime();
          return Math.abs(emailMs - ts) <= TWO_DAYS_MS;
        })
        .sort(
          (a, b) =>
            Math.abs(emailMs - new Date(a.createdAtUtc).getTime()) -
            Math.abs(emailMs - new Date(b.createdAtUtc).getTime()),
        )[0];
      if (recentAutopilot) return recentAutopilot;
    }

    // 3. For interview/rejection updates (or generic confirmations), match most recent entry
    //    for the same company within 30 days if LinkedIn wasn't explicitly a brand-new role.
    if (!isLinkedInManual) {
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
      return entries
        .filter((e) => companiesMatch(e.companyName) && new Date(e.createdAtUtc).getTime() >= thirtyDaysAgo)
        .sort((a, b) => new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime())[0];
    }

    return undefined;
  }

  private shouldAdvanceStage(
    current: ApplicationLifecycleStage,
    incoming: ApplicationLifecycleStage,
  ): boolean {
    const rank: Partial<Record<ApplicationLifecycleStage, number>> = {
      [ApplicationLifecycleStage.Queued]: 1,
      [ApplicationLifecycleStage.Applying]: 2,
      [ApplicationLifecycleStage.Submitted]: 3,
      [ApplicationLifecycleStage.AcknowledgedByEmployer]: 4,
      [ApplicationLifecycleStage.InterviewScheduled]: 5,
      [ApplicationLifecycleStage.OfferReceived]: 6,
      [ApplicationLifecycleStage.Rejected]: 6,
      [ApplicationLifecycleStage.Withdrawn]: 6,
    };
    return (rank[incoming] ?? 0) > (rank[current] ?? 0);
  }

  private loadState(): void {
    try {
      const raw = this.dbService.getSetting<PersistedEmailSyncState>(EMAIL_SYNC_SETTINGS_KEY);
      if (!raw) return;
      (raw.processedMessageIds ?? []).forEach((id) => this.processedIds.add(id));
      this.lastSyncedAtUtc = raw.lastSyncedAtUtc ?? null;
      this.lastResult = raw.lastResult ?? null;
    } catch {
      // ignore corrupted cache
    }
  }

  private saveState(): void {
    try {
      const payload: PersistedEmailSyncState = {
        processedMessageIds: Array.from(this.processedIds).slice(-2000),
        lastSyncedAtUtc: this.lastSyncedAtUtc,
        lastResult: this.lastResult,
      };
      this.dbService.setSetting(EMAIL_SYNC_SETTINGS_KEY, payload);
    } catch (err) {
      this.logger.warn(`Failed to save email sync state: ${(err as Error).message}`);
    }
  }
}
