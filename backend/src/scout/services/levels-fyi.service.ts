import { Injectable, Logger } from '@nestjs/common';

const MCP_URL = 'https://mcp.levels.fyi/';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

const JOB_FAMILIES: Array<[RegExp, string]> = [
  [/engineering manager|manager,\s*software/i, 'software-engineering-manager'],
  [/product manager|\bpm\b/i, 'product-manager'],
  [/data scien/i, 'data-scientist'],
  [/designer|\bux\b/i, 'product-designer'],
  [/engineer|developer|\bswe\b|\bsde\b|programmer/i, 'software-engineer'],
];

const SENIORITY_KEYWORDS = ['distinguished', 'principal', 'staff', 'senior', 'junior'];

export interface LevelsFyiPayResult {
  status: 'ok' | 'no_data';
  reason?: string;
  companyName: string;
  jobFamily?: string;
  levelName?: string;
  location?: string | null;
  totalCompensationUsd?: number | null;
  baseSalaryUsd?: number | null;
  equityUsd?: number | null;
  bonusUsd?: number | null;
  currency?: string;
}

export function jobFamilyForTitle(title: string): string | null {
  for (const [re, slug] of JOB_FAMILIES) {
    if (re.test(title ?? '')) return slug;
  }
  return null;
}

export function seniorityForTitle(title: string): string | null {
  let low = (title ?? '').toLowerCase();
  if (/\bsr\.?\b/.test(low)) low += ' senior';
  for (const word of SENIORITY_KEYWORDS) {
    if (low.includes(word)) return word;
  }
  return null;
}

export function locationQueryFromText(location: string): string | null {
  for (const part of (location ?? '').split(/[;|/]|\bor\b/i)) {
    const city = (part.split(',')[0] ?? '').trim();
    if (
      city &&
      !/^(?:remote|hybrid|on-?site|united states|usa|us|multiple locations)$/i.test(city)
    ) {
      return city;
    }
  }
  return null;
}

@Injectable()
export class LevelsFyiService {
  private readonly logger = new Logger(LevelsFyiService.name);
  private readonly cache = new Map<string, { expiresAt: number; result: LevelsFyiPayResult }>();
  private nextId = 1;

  async getPayForJob(companyName: string, jobTitle: string, locationText: string): Promise<LevelsFyiPayResult> {
    const family = jobFamilyForTitle(jobTitle);
    if (!family) {
      return { status: 'no_data', companyName, reason: 'Unsupported job family for pay lookup' };
    }

    const seniority = seniorityForTitle(jobTitle);
    const city = locationQueryFromText(locationText);
    const cacheKey = `${companyName.toLowerCase()}::${family}::${seniority ?? ''}::${city ?? ''}`;

    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }

    try {
      const companies = await this.callMcp('search_companies', { searchText: companyName });
      const matched = Array.isArray(companies) ? companies[0] : null;
      if (!matched?.slug) {
        const res: LevelsFyiPayResult = {
          status: 'no_data',
          companyName,
          reason: `Company "${companyName}" not found on Levels.fyi`,
        };
        this.cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, result: res });
        return res;
      }

      const levels = await this.callMcp('get_company_levels', {
        companySlug: matched.slug,
        jobFamilySlug: family,
      });

      const levelList = Array.isArray(levels) ? levels : [];
      const chosenLevel = this.pickLevel(levelList, seniority) ?? levelList[Math.floor(levelList.length / 2)];
      if (!chosenLevel?.level) {
        const res: LevelsFyiPayResult = {
          status: 'no_data',
          companyName,
          reason: 'No matching level data available',
        };
        this.cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, result: res });
        return res;
      }

      const comp = await this.callMcp('get_company_compensation', {
        companySlug: matched.slug,
        jobFamilySlug: family,
        levelName: chosenLevel.level,
        ...(city ? { location: city } : {}),
      });

      const medianTotal =
        comp?.medianTotalCompensation ??
        comp?.totalCompensation ??
        comp?.avgTotalCompensation ??
        null;

      const result: LevelsFyiPayResult = medianTotal
        ? {
            status: 'ok',
            companyName,
            jobFamily: family,
            levelName: chosenLevel.level,
            location: city,
            totalCompensationUsd: Number(medianTotal) || null,
            baseSalaryUsd: Number(comp?.medianBaseSalary ?? comp?.baseSalary ?? 0) || null,
            equityUsd: Number(comp?.medianStockGrant ?? comp?.equity ?? 0) || null,
            bonusUsd: Number(comp?.medianBonus ?? comp?.bonus ?? 0) || null,
            currency: 'USD',
          }
        : {
            status: 'no_data',
            companyName,
            reason: 'No compensation samples for this level/location',
          };

      this.cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, result });
      return result;
    } catch (err) {
      this.logger.debug(`Levels.fyi lookup unavailable for ${companyName}: ${(err as Error).message}`);
      return {
        status: 'no_data',
        companyName,
        reason: (err as Error).message,
      };
    }
  }

  private pickLevel(
    levels: Array<{ level?: string; secondaryLevelName?: string }>,
    seniority: string | null,
  ): { level?: string } | null {
    if (!seniority || levels.length === 0) return null;
    const idx = SENIORITY_KEYWORDS.indexOf(seniority);
    const stronger = idx >= 0 ? SENIORITY_KEYWORDS.slice(0, idx) : [];
    for (const lvl of levels) {
      const name = `${lvl.level ?? ''} ${lvl.secondaryLevelName ?? ''}`.toLowerCase();
      if (name.includes(seniority) && !stronger.some((w) => name.includes(w))) {
        return lvl;
      }
    }
    return null;
  }

  private async callMcp(name: string, args: Record<string, unknown>): Promise<any> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(MCP_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json, text/event-stream',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: this.nextId++,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let body = await res.text();
      if (body.includes('data:')) {
        const lines = body
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trim());
        body = lines[lines.length - 1] ?? '';
      }
      const msg = JSON.parse(body);
      if (msg.error) throw new Error(msg.error.message ?? 'MCP error');
      const content = Array.isArray(msg.result?.content) ? msg.result.content : [];
      const text = content
        .filter((c: any) => c.type === 'text')
        .map((c: any) => c.text ?? '')
        .join('');
      if (msg.result?.isError) throw new Error(text || 'MCP tool error');
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    } finally {
      clearTimeout(timer);
    }
  }
}
