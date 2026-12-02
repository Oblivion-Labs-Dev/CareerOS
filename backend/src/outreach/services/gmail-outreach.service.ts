import { Injectable, Logger, Optional } from '@nestjs/common';
import { readFileSync } from 'fs';
import { ImapFlow } from 'imapflow';
import * as nodemailer from 'nodemailer';
import { SettingsService } from '../../settings/settings.service';
import { OutreachRunSummary, Prospect } from '../models/outreach.models';

export interface GmailDraftRequest {
  prospect: Prospect;
  subject: string;
  body: string;
  safeReviewMode: boolean;
  attachResume: boolean;
  resumeAbsolutePath: string | null;
  senderName?: string;
  resumeAttachmentFilename?: string;
}

export interface GmailDraftAppendResult {
  deliveredTo: string;
  resumeAttached: boolean;
  finalSubject: string;
  finalBody: string;
}

@Injectable()
export class GmailOutreachService {
  private readonly logger = new Logger(GmailOutreachService.name);

  constructor(@Optional() private readonly settingsService?: SettingsService) {}

  getCredentials(): { user: string; pass: string } {
    if (this.settingsService) {
      const g = this.settingsService.getResolvedSettings().gmail;
      return { user: g.user, pass: g.appPassword };
    }
    return {
      user: (process.env.GMAIL_USER ?? '').trim(),
      pass: (process.env.GMAIL_APP_PASSWORD ?? '').trim(),
    };
  }

  isConfigured(): boolean {
    const { user, pass } = this.getCredentials();
    return Boolean(user && pass);
  }

  async appendDraftsToGmail(
    items: GmailDraftRequest[],
  ): Promise<Array<{ ok: true; res: GmailDraftAppendResult } | { ok: false; error: string; res: GmailDraftAppendResult }>> {
    const { user, pass } = this.getCredentials();
    if (!user || !pass) {
      throw new Error('Gmail address and App Password must be configured in Settings.');
    }

    const built = items.map((item) => this.prepareMime(item, user));

    const client = new ImapFlow({
      host: 'imap.gmail.com',
      port: 993,
      secure: true,
      auth: { user, pass },
      logger: false,
    });
    client.on('error', (err) => {
      this.logger.warn(`ImapFlow outreach socket error: ${(err as Error).message ?? err}`);
    });

    const results: Array<
      { ok: true; res: GmailDraftAppendResult } | { ok: false; error: string; res: GmailDraftAppendResult }
    > = [];

    try {
      await client.connect();
      const draftsMailbox = await this.resolveDraftsMailbox(client);
      this.logger.log(`Appending ${built.length} draft(s) to Gmail mailbox '${draftsMailbox}'...`);

      for (const entry of built) {
        try {
          await client.append(draftsMailbox, entry.mimeBuffer, ['\\Draft']);
          results.push({ ok: true, res: entry.meta });
        } catch (err) {
          results.push({ ok: false, error: (err as Error).message, res: entry.meta });
        }
      }

      await client.logout();
    } catch (err) {
      try {
        await client.logout();
      } catch {
        /* ignore */
      }
      throw err;
    }

    return results;
  }

  async sendDailyDigestEmail(summary: OutreachRunSummary): Promise<void> {
    const { user, pass } = this.getCredentials();
    if (!user || !pass) {
      throw new Error('Gmail address and App Password must be configured in Settings.');
    }

    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user, pass },
    });

    const dateLabel = new Date(summary.runAtUtc).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    const modeLabel = summary.safeReviewMode ? 'Safe Review Mode' : 'Live Drafts';
    const subject = `Zapply Daily Outreach: ${summary.draftedCount} Personalized Drafts Ready (${dateLabel}) [${modeLabel}]`;

    const textLines: string[] = [
      `Zapply Daily Outreach Summary (${dateLabel})`,
      `Mode: ${modeLabel}`,
      `Drafted: ${summary.draftedCount} | Failed: ${summary.failedCount} | Newly Discovered: ${summary.discoveredCount}`,
      ``,
      summary.safeReviewMode
        ? `All ${summary.draftedCount} drafts are saved in your Gmail Drafts folder addressed to YOU (${user}) for safe review. Click "Promote to Live Draft" in Zapply when you're ready to address any draft to the hiring manager.`
        : `All ${summary.draftedCount} drafts are saved in your Gmail Drafts folder addressed directly to the prospects.`,
      ``,
      `============================================================`,
      ``,
    ];

    summary.drafts.forEach((d, idx) => {
      textLines.push(
        `#${idx + 1} | ${d.companyName} — ${d.prospectName} (${d.prospectTitle})`,
        `Intended Email: ${d.prospectEmail}`,
        `Role: ${d.roleHiringFor}${d.sourceUrl ? ` | Source: ${d.sourceUrl}` : ''}`,
        `Subject: ${d.subject}`,
        `---`,
        d.body,
        ``,
        `============================================================`,
        ``,
      );
    });

    const htmlRows = summary.drafts
      .map(
        (d, idx) => `
      <div style="border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-bottom:16px;background:#ffffff;">
        <div style="font-size:13px;color:#0f766e;font-weight:700;margin-bottom:4px;">
          #${idx + 1} · ${this.escapeHtml(d.companyName)} — ${this.escapeHtml(d.prospectName)} (${this.escapeHtml(d.prospectTitle)})
        </div>
        <div style="font-size:12px;color:#475569;margin-bottom:10px;">
          <strong>Intended To:</strong> ${this.escapeHtml(d.prospectEmail)} ·
          <strong>Role:</strong> ${this.escapeHtml(d.roleHiringFor)}
          ${d.sourceUrl ? ` · <a href="${this.escapeHtml(d.sourceUrl)}" style="color:#0f766e;">Source</a>` : ''}
        </div>
        <div style="font-size:13px;font-weight:600;color:#0f172a;margin-bottom:8px;">
          Subject: ${this.escapeHtml(d.subject)}
        </div>
        <pre style="white-space:pre-wrap;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;font-size:13px;line-height:1.5;color:#1e293b;margin:0;background:#f8fafc;padding:12px;border-radius:8px;">${this.escapeHtml(d.body)}</pre>
      </div>`,
      )
      .join('\n');

    const html = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:740px;margin:0 auto;padding:20px;background:#f1f5f9;">
        <div style="background:#0f766e;color:#ffffff;padding:18px 22px;border-radius:14px;margin-bottom:18px;">
          <h2 style="margin:0 0 6px 0;font-size:18px;">Zapply Daily Outreach — ${summary.draftedCount} Personalized Drafts</h2>
          <p style="margin:0;font-size:13px;opacity:0.92;">
            ${modeLabel} · ${dateLabel} · Saved to your Gmail Drafts folder${summary.drafts[0]?.resumeAttached ? ' with your resume attached' : ''}.
          </p>
        </div>
        ${htmlRows}
      </div>`;

    await transporter.sendMail({
      from: `Zapply Outreach <${user}>`,
      to: user,
      subject,
      text: textLines.join('\n'),
      html,
    });

    this.logger.log(`Sent daily outreach digest (${summary.draftedCount} drafts) to ${user}`);
  }

  private async resolveDraftsMailbox(client: ImapFlow): Promise<string> {
    const mailboxes = await client.list();
    const special = mailboxes.find(
      (m) => m.specialUse === '\\Drafts' || /drafts/i.test(m.path),
    );
    return special?.path ?? '[Gmail]/Drafts';
  }

  prepareMime(
    item: GmailDraftRequest,
    gmailUser: string,
  ): { mimeBuffer: Buffer; meta: GmailDraftAppendResult } {
    const deliveredTo = item.safeReviewMode ? gmailUser : item.prospect.email;
    const toHeader = item.safeReviewMode
      ? gmailUser
      : `${this.sanitizeHeaderName(item.prospect.name)} <${item.prospect.email}>`;

    const finalSubject = item.safeReviewMode
      ? `[DRAFT FOR: ${item.prospect.companyName} — ${item.prospect.name}] ${item.subject}`
      : item.subject;

    const banner = item.safeReviewMode
      ? [
          `--- ZAPPLY SAFE REVIEW DRAFT ---`,
          `Intended To: ${item.prospect.name} <${item.prospect.email}> (${item.prospect.title} @ ${item.prospect.companyName})`,
          `Role: ${item.prospect.roleHiringFor}${item.prospect.sourceUrl ? ` | Source: ${item.prospect.sourceUrl}` : ''}`,
          `--------------------------------`,
          ``,
        ].join('\n')
      : '';

    const finalBody = `${banner}${item.body}`;

    let resumeBase64: string | null = null;
    if (item.attachResume && item.resumeAbsolutePath) {
      try {
        resumeBase64 = readFileSync(item.resumeAbsolutePath).toString('base64');
      } catch (err) {
        this.logger.warn(`Could not read resume at ${item.resumeAbsolutePath}: ${(err as Error).message}`);
      }
    }

    const senderDisplay = this.sanitizeHeaderName(item.senderName || 'Candidate');
    const attachmentName = this.sanitizeHeaderName(item.resumeAttachmentFilename || 'Resume.pdf');

    const headers = [
      `From: ${senderDisplay} <${gmailUser}>`,
      `To: ${toHeader}`,
      `Subject: ${this.encodeRfc2047(finalSubject)}`,
      `Date: ${new Date().toUTCString()}`,
      `MIME-Version: 1.0`,
      `X-Zapply-Intended-To: ${item.prospect.email}`,
      `X-Zapply-Company: ${this.sanitizeHeaderName(item.prospect.companyName)}`,
    ];

    let rawMime: string;
    if (resumeBase64) {
      const boundary = `----=_Zapply_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const wrappedB64 = resumeBase64.replace(/.{1,76}/g, '$&\r\n');
      rawMime = [
        ...headers,
        `Content-Type: multipart/mixed; boundary="${boundary}"`,
        ``,
        `--${boundary}`,
        `Content-Type: text/plain; charset="UTF-8"`,
        `Content-Transfer-Encoding: base64`,
        ``,
        Buffer.from(finalBody, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n'),
        `--${boundary}`,
        `Content-Type: application/pdf; name="${attachmentName}"`,
        `Content-Disposition: attachment; filename="${attachmentName}"`,
        `Content-Transfer-Encoding: base64`,
        ``,
        wrappedB64,
        `--${boundary}--`,
        ``,
      ].join('\r\n');
    } else {
      rawMime = [
        ...headers,
        `Content-Type: text/plain; charset="UTF-8"`,
        `Content-Transfer-Encoding: 8bit`,
        ``,
        finalBody.replace(/\r?\n/g, '\r\n'),
        ``,
      ].join('\r\n');
    }

    return {
      mimeBuffer: Buffer.from(rawMime, 'utf8'),
      meta: {
        deliveredTo,
        resumeAttached: Boolean(resumeBase64),
        finalSubject,
        finalBody,
      },
    };
  }

  private encodeRfc2047(str: string): string {
    if (/^[\x20-\x7E]*$/.test(str)) return str;
    return `=?UTF-8?B?${Buffer.from(str, 'utf8').toString('base64')}?=`;
  }

  private sanitizeHeaderName(str: string): string {
    return str.replace(/[\r\n"<>]/g, ' ').trim();
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
