/**
 * Greenhouse Email Verification Code Interceptor — TypeScript port of CareerOS
 * greenhouse_verification_service.py.
 *
 * After clicking Submit on a Greenhouse form the board sometimes shows an
 * 8-character security-code modal.  Greenhouse sends the code to the
 * candidate's email immediately.  This service:
 *   1. Polls Gmail via IMAP for a "Security code" email addressed to the
 *      company we just applied to.
 *   2. Extracts the 8-character alphanumeric code.
 *   3. Fills the code into the on-screen modal and clicks Submit.
 */

import { Injectable, Logger } from '@nestjs/common';
import { ImapFlow } from 'imapflow';
import type { Page } from 'playwright';

// How long to wait for the verification code prompt to appear on screen (seconds)
const PROMPT_WAIT_SEC = 30;
// How long to poll Gmail for the code after the prompt appears (seconds)
const CODE_POLL_TIMEOUT_SEC = 150;
const CODE_POLL_INTERVAL_MS = 2500;

// Optional fallback IMAP credentials (env only — never hardcoded)
const GMAIL_USER = process.env.GMAIL_USER ?? '';
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD ?? '';
// Option A: zero-cost Cloudflare Email Worker -> stateless cloud OTP relay
const CAREEROS_RELAY_URL = (process.env.CAREEROS_RELAY_URL ?? '').replace(/\/+$/, '');
const CAREEROS_ACCOUNT_TOKEN = process.env.CAREEROS_ACCOUNT_TOKEN ?? '';

@Injectable()
export class GreenhouseVerificationService {
  private readonly logger = new Logger(GreenhouseVerificationService.name);

  /**
   * Detect the Greenhouse verification code prompt, fetch the code from Gmail,
   * fill it into the form, and click the final submit button.
   * Returns true if a verification step was handled (code entered + re-submitted).
   */
  async handleVerificationFlow(page: Page, companyName: string, _candidateEmail: string): Promise<boolean> {
    const startTime = Date.now();
    this.logger.log(`Verification service: watching for security code screen for ${companyName} (${PROMPT_WAIT_SEC}s)...`);

    // 1. Poll for the verification prompt on screen
    const hasPrompt = await this.pollForPrompt(page, PROMPT_WAIT_SEC * 1000);
    if (!hasPrompt) {
      this.logger.debug(`Verification service: no code prompt detected for ${companyName}`);
      return false;
    }

    this.logger.log(`Greenhouse security code prompt detected for ${companyName}. Polling OTP relay / Gmail...`);

    // 2. Fetch the code from Gmail
    const code = await this.pollGmailForCode(companyName, startTime);
    if (!code || code.length !== 8) {
      this.logger.warn(`Could not obtain 8-char code for ${companyName} (got: ${code ?? 'null'})`);
      return false;
    }

    this.logger.log(`Autofilling verification code [${code}] for ${companyName}`);

    // 3. Fill the code into the on-screen inputs
    await this.fillCode(page, code);

    // 4. Click the submit/confirm button
    await this.clickVerifySubmit(page);

    // 5. Wait for confirmation
    await page.waitForTimeout(4000).catch(() => {});
    try {
      await page.waitForLoadState('networkidle', { timeout: 10000 });
    } catch { /* ignore */ }

    return true;
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private async pollForPrompt(page: Page, timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    let attempt = 0;
    while (Date.now() < deadline) {
      attempt++;

      // Method 1: Check all frames for prompt text
      const allFrames = [page.mainFrame(), ...page.frames().filter((f) => f !== page.mainFrame())];
      for (const frame of allFrames) {
        try {
          const frameText = await frame.innerText('body').catch(() => '');
          if (frameText && this.hasPromptText(frameText)) {
            this.logger.log(`Prompt text found in frame ${frame.url().slice(0, 80)} (attempt ${attempt})`);
            return true;
          }
          if (attempt === 1 && frameText) {
            this.logger.debug(`Frame text sample [${frame.url().slice(0, 60)}]: ${frameText.slice(0, 100).replace(/\s+/g, ' ')}`);
          }
        } catch { /* frame may have been detached */ }
      }

      // Method 2: Check for security code input element (works even if text is in a frame we can't read)
      // Greenhouse uses individual 1-char inputs OR a single 8-char input for the code
      const hasCodeInput = await page.evaluate(() => {
        // Look across main doc and all accessible iframes
        function checkDoc(doc: Document): boolean {
          const sel1 = doc.querySelector('input[maxlength="1"][required], input[name*="code" i], input[autocomplete="one-time-code"]');
          if (sel1) return true;
          try {
            for (let i = 0; i < doc.querySelectorAll('iframe').length; i++) {
              const iframe = doc.querySelectorAll('iframe')[i] as HTMLIFrameElement;
              try {
                const idoc = iframe.contentDocument;
                if (idoc && checkDoc(idoc)) return true;
              } catch { /* cross-origin */ }
            }
          } catch { /* ignore */ }
          return false;
        }
        return checkDoc(document);
      }).catch(() => false);

      if (hasCodeInput) {
        this.logger.log(`Security code input element detected (attempt ${attempt})`);
        return true;
      }

      // Log the greenhouse iframe text every 5th attempt to track content changes
      if (attempt % 5 === 0) {
        for (const frame of page.frames()) {
          const fu = frame.url();
          if (fu.includes('greenhouse.io') || fu.includes('job-boards')) {
            const ft = await frame.innerText('body').catch(() => '');
            if (ft) this.logger.debug(`GH frame [attempt ${attempt}]: ${ft.slice(0, 120).replace(/\s+/g, ' ')}`);
          }
        }
      }
      if (attempt === 1 || attempt % 5 === 0) {
        this.logger.debug(`Verification poll attempt ${attempt}: no prompt yet (page: ${page.url().slice(0, 80)})`);
      }
      await page.waitForTimeout(1000).catch(() => {});
    }
    this.logger.debug(`Verification poll: no prompt found after ${attempt} attempts`);
    return false;
  }

  private hasPromptText(text: string): boolean {
    const low = text.toLowerCase();
    return (
      low.includes('verification code was sent to') ||
      low.includes('enter the 8-character code') ||
      low.includes('security code') ||
      low.includes('enter the code') ||
      low.includes('check your email') ||
      low.includes('verify your email') ||
      low.includes('code has been sent') ||
      low.includes('we sent a code') ||
      low.includes('confirm your email')
    );
  }

  private async fetchCodeFromRelay(companyName: string, startTime: number): Promise<string | null> {
    const relayUrl = (process.env.CAREEROS_RELAY_URL ?? CAREEROS_RELAY_URL).replace(/\/+$/, '');
    const token = process.env.CAREEROS_ACCOUNT_TOKEN ?? CAREEROS_ACCOUNT_TOKEN;
    if (!relayUrl || !token) return null;

    const url = `${relayUrl}/api/cloud/otp/latest?company=${encodeURIComponent(companyName)}&since=${startTime}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { found?: boolean; code?: string };
    if (data?.found && typeof data.code === 'string' && /^[A-Za-z0-9]{6,10}$/.test(data.code.trim())) {
      return data.code.trim();
    }
    return null;
  }

  private async pollGmailForCode(companyName: string, startTime: number): Promise<string | null> {
    const hasRelay = Boolean(
      (process.env.CAREEROS_RELAY_URL ?? CAREEROS_RELAY_URL) &&
      (process.env.CAREEROS_ACCOUNT_TOKEN ?? CAREEROS_ACCOUNT_TOKEN),
    );
    const hasImap = Boolean(
      (process.env.GMAIL_USER ?? GMAIL_USER) &&
      (process.env.GMAIL_APP_PASSWORD ?? GMAIL_APP_PASSWORD),
    );

    if (!hasRelay && !hasImap) {
      this.logger.warn('No OTP relay or IMAP credentials configured — skipping verification code fetch');
      return null;
    }

    const deadline = Date.now() + CODE_POLL_TIMEOUT_SEC * 1000;
    while (Date.now() < deadline) {
      if (hasRelay) {
        const relayCode = await this.fetchCodeFromRelay(companyName, startTime).catch((err) => {
          this.logger.debug(`Cloud OTP relay poll error: ${err?.message ?? err}`);
          return null;
        });
        if (relayCode) return relayCode;
      }

      if (hasImap) {
        const imapCode = await this.fetchCodeFromGmail(companyName, startTime).catch((err) => {
          this.logger.debug(`IMAP poll error: ${err.message ?? err}`);
          return null;
        });
        if (imapCode) return imapCode;
      }

      await new Promise<void>((r) => setTimeout(r, CODE_POLL_INTERVAL_MS));
    }
    this.logger.warn(`Timed out waiting for Greenhouse code for ${companyName}`);
    return null;
  }

  private async fetchCodeFromGmail(companyName: string, startTime: number): Promise<string | null> {
    const client = new ImapFlow({
      host: 'imap.gmail.com',
      port: 993,
      secure: true,
      auth: { user: process.env.GMAIL_USER ?? GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD ?? GMAIL_APP_PASSWORD },
      logger: false,
    });
    client.on('error', (err) => {
      this.logger.debug(`ImapFlow verification socket error: ${(err as Error).message ?? err}`);
    });

    try {
      await client.connect();
      await client.mailboxOpen('INBOX', { readOnly: true });

      const companyWords = companyName.replace(/[^a-zA-Z0-9 ]/g, ' ').split(' ').filter((w) => w.length > 2).map((w) => w.toLowerCase());
      const companyClean = companyName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

      // Search for security code emails
      const msgsResult = await client.search({ subject: 'Security code' }, { uid: true });
      const msgs: number[] = Array.isArray(msgsResult) ? (msgsResult as number[]) : [];
      const recentMsgs = msgs.slice(-5);

      for (const uid of [...recentMsgs].reverse()) {
        const msg = await client.fetchOne(`${uid}`, { source: true }, { uid: true }).catch(() => null);
        if (!msg || !(msg as { source?: Buffer }).source) continue;

        const raw = ((msg as { source: Buffer }).source).toString('utf8');

        // Extract subject and date
        const subjectMatch = raw.match(/^Subject:\s*(.+)$/im);
        const dateMatch = raw.match(/^Date:\s*(.+)$/im);
        const subject = subjectMatch?.[1]?.trim() ?? '';
        const msgDate = dateMatch?.[1] ? new Date(dateMatch[1]).getTime() : 0;

        const subLow = subject.toLowerCase();
        if (!subLow.includes('security code') && !subLow.includes('verification code')) continue;

        // Age check — accept emails from within 10s before this run started
        if (msgDate > 0 && msgDate < startTime - 10000) continue;

        // Company match
        const subjectCoMatch = subLow.match(/security code for\s+(?:your\s+application\s+to\s+)?(.+)$/);
        const subjectCo = subjectCoMatch?.[1]?.trim() ?? '';
        const subjectCoClean = subjectCo.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

        let isForCompany = false;
        if (subjectCo) {
          if (subjectCoClean.includes(companyClean) || companyClean.includes(subjectCoClean)) {
            isForCompany = true;
          } else if (companyWords.some((w) => subjectCo.includes(w))) {
            isForCompany = true;
          } else if (
            subjectCoClean.length >= 3 && companyClean.length >= 3 &&
            (subjectCoClean.startsWith(companyClean.slice(0, 4)) || companyClean.startsWith(subjectCoClean.slice(0, 4)))
          ) {
            isForCompany = true;
          } else if (msgDate >= startTime - 10000) {
            // A recently arrived code — only application running, so it must be ours
            this.logger.log(`Accepting code for '${subjectCo}' as ${companyName}: arrived after attempt started`);
            isForCompany = true;
          }
        } else {
          isForCompany = companyWords.some((w) => raw.toLowerCase().includes(w));
        }

        if (!isForCompany) continue;

        const code = this.extractCode(raw);
        if (code) {
          this.logger.log(`Fetched code '${code}' for ${companyName} (Subject: ${subject})`);
          await client.logout();
          return code;
        }
      }

      await client.logout();
    } catch (err) {
      try { await client.logout(); } catch { /* ignore */ }
      throw err;
    }

    return null;
  }

  private extractCode(body: string): string | null {
    // Method 1: Inside <h1>/<h2>/<h3> tag
    const hMatch = body.match(/<h[1-3][^>]*>\s*([A-Za-z0-9]{8})\s*<\/h[1-3]>/i);
    if (hMatch) return hMatch[1].trim();

    // Method 2: After "security code field" text
    const textMatch = body.match(/security code field[^\n]*\s*([A-Za-z0-9]{8})\b/i);
    if (textMatch) return textMatch[1].trim();

    // Method 3: Any prominent 8-char alphanumeric with both letters and digits
    const STOP_WORDS = new Set(['viewport', 'intended', 'received', 'allowpng', 'contract', 'business', 'ironclad', 'features', 'complete', 'interest']);
    const candidates = body.match(/\b[A-Za-z0-9]{8}\b/g) ?? [];
    for (const c of candidates) {
      const cl = c.toLowerCase();
      if (!STOP_WORDS.has(cl) && /[0-9]/.test(c) && /[a-zA-Z]/.test(c)) {
        return c;
      }
    }

    return null;
  }

  private async fillCode(page: Page, code: string): Promise<void> {
    // Check all frames to find the code input (may be in a Greenhouse iframe)
    const allFrames = [page.mainFrame(), ...page.frames().filter((f) => f !== page.mainFrame())];

    for (const frame of allFrames) {
      try {
        const inputs = frame.locator('input[name*="code" i], input[id*="code" i], input[maxlength="1"], input[autocomplete="one-time-code"], .security-code input');
        const count = await inputs.count().catch(() => 0);

        if (count >= 8) {
          this.logger.log(`Filling 8-char code into ${count} individual inputs in frame ${frame.url().slice(0, 60)}`);
          for (let i = 0; i < 8; i++) {
            await inputs.nth(i).click({ force: true }).catch(() => {});
            await inputs.nth(i).fill(code[i] ?? '').catch(() => {});
            await page.waitForTimeout(50).catch(() => {});
          }
          await page.waitForTimeout(500).catch(() => {});
          return;
        } else if (count > 0) {
          this.logger.log(`Filling code into single input in frame ${frame.url().slice(0, 60)}`);
          await inputs.first().click({ force: true }).catch(() => {});
          await inputs.first().fill(code).catch(() => {});
          await page.waitForTimeout(500).catch(() => {});
          return;
        }
      } catch { /* frame detached or inaccessible */ }
    }

    // Fallback: type directly
    this.logger.warn('No code input found — typing code directly');
    await page.keyboard.type(code).catch(() => {});
    await page.waitForTimeout(500).catch(() => {});
  }

  private async clickVerifySubmit(page: Page): Promise<void> {
    const selectors = [
      'button[data-qa="btn-submit"]',
      'button[type="submit"]:has-text("Submit")',
      'button:has-text("Submit Application")',
      'button:has-text("Submit application")',
      'button:has-text("Confirm")',
      'button:has-text("Verify")',
      'input[type="submit"]',
      '#submit_app',
    ];

    // Check all frames
    const allFrames = [page.mainFrame(), ...page.frames().filter((f) => f !== page.mainFrame())];
    for (const frame of allFrames) {
      for (const sel of selectors) {
        try {
          const btn = frame.locator(sel).first();
          if (await btn.isVisible({ timeout: 500 }).catch(() => false)) {
            await btn.click({ force: true }).catch(() => {});
            this.logger.log(`Clicked verification submit in frame ${frame.url().slice(0, 60)}: ${sel}`);
            return;
          }
        } catch { /* frame detached */ }
      }
    }

    this.logger.warn('No verification submit button found in any frame');
  }
}
