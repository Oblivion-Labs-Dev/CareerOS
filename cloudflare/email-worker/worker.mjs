const WRAPPER_DOMAINS = new Set([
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
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'yahoo.com',
  'sutra.run',
]);

function extractHeaderAddress(raw) {
  if (!raw) return '';
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).trim().toLowerCase();
}

function titleCase(str) {
  return str
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function extractCompany(from, subject) {
  const patterns = [
    /security code for (?:your application to )?([^.!\n\r]+)/i,
    /verification code for (?:your application to )?([^.!\n\r]+)/i,
    /thank you for applying to ([^.!\n\r—–-]+)/i,
    /thanks for applying to ([^.!\n\r—–-]+)/i,
    /application (?:received|to|with|for) (?:at |to |for )?([^.!\n\r—–-]+)/i,
    /interview (?:with|at) ([^.!\n\r—–-]+)/i,
    /offer from ([^.!\n\r—–-]+)/i,
  ];
  for (const re of patterns) {
    const m = subject.match(re);
    if (m && m[1]) {
      const cleaned = m[1].replace(/\b(inc|llc|corp|ltd|co)\.?$/i, '').trim();
      if (cleaned.length >= 2 && cleaned.length <= 60) return cleaned;
    }
  }

  const displayMatch = from.match(/^"?([^"<]+)"?\s*</);
  if (displayMatch && displayMatch[1]) {
    const name = displayMatch[1].replace(/\b(careers|recruiting|talent|jobs|no-?reply|notifications?)\b/gi, '').trim();
    if (name.length >= 2 && name.length <= 50) return name;
  }

  const addr = extractHeaderAddress(from);
  const domain = addr.split('@')[1] || '';
  if (domain && !WRAPPER_DOMAINS.has(domain)) {
    const parts = domain.split('.');
    const base = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
    if (base && base.length >= 2) return titleCase(base);
  }
  return 'Unknown';
}

function detectStage(subject, body) {
  const hay = `${subject}\n${body}`.toLowerCase();
  if (/(security code|verification code|one-time code|otp|confirm your email)/i.test(subject)) {
    return 'VERIFICATION_CODE';
  }
  if (/\b(offer letter|pleased to offer|extending an offer|job offer)\b/i.test(hay)) {
    return 'OFFER';
  }
  if (/\b(interview|schedule a call|phone screen|technical screen|onsite|hiring manager)\b/i.test(hay)) {
    return 'INTERVIEW';
  }
  if (/\b(assessment|hackerrank|codesignal|codility|take-home|coding challenge)\b/i.test(hay)) {
    return 'ASSESSMENT';
  }
  if (/\b(unfortunately|not moving forward|decided to proceed with other|will not be advancing|other candidates)\b/i.test(hay)) {
    return 'REJECTED';
  }
  if (/\b(thank you for applying|thanks for applying|application received|received your application)\b/i.test(hay)) {
    return 'APPLIED';
  }
  if (/(security code|verification code)/i.test(hay)) {
    return 'VERIFICATION_CODE';
  }
  return 'UPDATE';
}

function extractVerificationCode(subject, body) {
  const text = `${subject}\n${body}`;
  // Strip quoted-printable soft breaks and HTML tags for cleaner matching
  const flat = text
    .replace(/=\r?\n/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ');

  const contextual = [
    /(?:security|verification|confirmation|one-time|access)\s+code[^A-Za-z0-9]{0,40}\b([A-Za-z0-9]{8})\b/i,
    /(?:code is|enter this code|copy and paste)[^A-Za-z0-9]{0,30}\b([A-Za-z0-9]{6,8})\b/i,
    /\b([A-Za-z0-9]{8})\b[^A-Za-z0-9]{0,25}(?:security|verification)\s+code/i,
  ];
  for (const re of contextual) {
    const m = flat.match(re);
    if (m && m[1]) {
      const candidate = m[1].trim();
      if (!/^(security|verified|codehere|password|applying|received)$/i.test(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

async function readHeadText(stream, maxBytes = 65536) {
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const merged = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const c of chunks) {
    const take = Math.min(c.byteLength, merged.byteLength - offset);
    merged.set(c.subarray(0, take), offset);
    offset += take;
    if (offset >= merged.byteLength) break;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

export default {
  async fetch() {
    return new Response(JSON.stringify({ ok: true, worker: 'careeros-email-relay' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  },

  async email(message, env) {
    const alias = extractHeaderAddress(message.to);
    const from = message.headers.get('from') || message.from || '';
    const subject = message.headers.get('subject') || '';
    const rawBody = await readHeadText(message.raw, 65536);

    const stage = detectStage(subject, rawBody);
    const company = extractCompany(from, subject);
    const verificationCode = stage === 'VERIFICATION_CODE' ? extractVerificationCode(subject, rawBody) : null;

    // Raw email content is discarded here — only minimal structured metadata leaves the worker.
    const payload = {
      alias,
      company,
      stage,
      verificationCode,
      receivedAtUtc: new Date().toISOString(),
    };

    const relayUrl = env.RELAY_URL;
    const relaySecret = env.RELAY_SECRET;
    if (!relayUrl || !relaySecret) {
      console.error('Missing RELAY_URL or RELAY_SECRET');
      return;
    }

    const res = await fetch(relayUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Relay-Secret': relaySecret,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      console.error(`Relay POST failed with HTTP ${res.status}`);
    }
  },
};
