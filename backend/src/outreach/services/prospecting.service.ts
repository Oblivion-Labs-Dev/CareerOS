import { Injectable, Logger, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { CompassService } from '../../compass/services/compass.service';
import { checkSeniority } from '../../compass/utils/seniority-filter.util';
import { PersonaService } from '../../persona/services/persona.service';
import { ScoutService } from '../../scout/services/scout.service';
import { SettingsService } from '../../settings/settings.service';
import { DiscoverProspectsResult, Prospect, ProspectSource } from '../models/outreach.models';
import { OutreachRepository } from '../repositories/outreach.repository';

interface AlgoliaStoryHit {
  objectID: string;
  title?: string;
  created_at?: string;
}

interface AlgoliaCommentHit {
  objectID: string;
  author?: string;
  comment_text?: string;
  created_at?: string;
}

export interface ManualProspectInput {
  name: string;
  email: string;
  title?: string;
  companyName: string;
  companyUrl?: string | null;
  roleHiringFor?: string;
  locationText?: string;
  techStack?: string[];
  contextSnippet?: string;
  source?: ProspectSource;
  sourceUrl?: string | null;
}

const TECH_KEYWORDS = [
  'TypeScript',
  'JavaScript',
  'Node.js',
  'NestJS',
  'React',
  'Next.js',
  'Python',
  'Java',
  'C#',
  '.NET',
  'Go',
  'Rust',
  'AWS',
  'Azure',
  'Kubernetes',
  'Docker',
  'PostgreSQL',
  'Redis',
  'Kafka',
  'MongoDB',
  'Distributed Systems',
  'Microservices',
  'AI',
  'LLM',
];

const IGNORED_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'sentry.io',
  'w3.org',
  'schema.org',
  'ycombinator.com',
]);

const IGNORED_LOCAL_SUBSTRINGS = [
  'accommodat',
  'accessib',
  'noreply',
  'no-reply',
  'donotreply',
  'legal',
  'privacy',
  'security',
  'compliance',
  'dmca',
  'ethics',
  'press',
  'media',
  'investor',
  'dpo',
  'gdpr',
  'support',
  'billing',
  'sales',
  'marketing',
  'abuse',
  'postmaster',
  'webmaster',
  'unsubscribe',
];

const IGNORED_EXACT_LOCALS = new Set(['ada', 'eeo', 'name', 'firstname', 'email', 'user', 'test']);

const EXCLUDED_ROLE_RE =
  /\b(senior|sr\.?|staff|principal|lead|manager|director|vp|head of|chief|cto|founding|architect|product manager|project manager|program manager|tpm|sde\s*(?:iii|3|iv|4)|l[5-9]|intern|internship|co-?op|freelanc|mobile|ios|android|embedded|firmware|hardware|robotics|blockchain|qa\b|sdet|design engineer|data analyst|sales|marketing)\b/i;

const TARGET_ROLE_RE =
  /\b(software engineer|software developer|sde\s*(?:i|ii|1|2)?|backend engineer|full[\s-]?stack engineer|platform engineer|cloud engineer|systems engineer|ai engineer|applied ai|agentic ai|llm engineer|genai engineer|ai software engineer|ai platform engineer|product engineer)\b/i;

const HIGH_YOE_RE =
  /\b(?:[5-9]|1[0-5])\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp|professional)|minimum\s+(?:of\s+)?[5-9]\s+years?/i;

const MID_LEVEL_ALLOWED_RE =
  /\b(2-3|2–3|1-3|1–3|2\+?\s*years?|3\+?\s*years?|early[\s-]?career|mid[\s-]?level|new grad|junior|sde\s*(?:i|ii|1|2)|multiple levels|various levels)\b/i;

const NON_US_LOC_RE =
  /\b(croatia|dubrovnik|india|bangalore|bengaluru|pune|hyderabad|mumbai|noida|cet|ist|utc\+|emea|apac|london|uk|united kingdom|berlin|germany|munich|paris|france|amsterdam|netherlands|dublin|ireland|toronto|vancouver|canada|sydney|melbourne|australia|singapore|poland|spain|sweden|zurich|switzerland|israel|tel aviv|japan|tokyo|brazil|mexico)\b/i;

const US_LOC_RE =
  /\b(u\.?s\.?a?|united states|us remote|remote\s*\(?us\)?|seattle|redmond|bellevue|san francisco|sf\b|bay area|new york|nyc|austin|boston|chicago|los angeles|la\b|denver|atlanta|california|washington|texas)\b/i;

@Injectable()
export class ProspectingService {
  private readonly logger = new Logger(ProspectingService.name);

  constructor(
    private readonly outreachRepository: OutreachRepository,
    private readonly scoutService: ScoutService,
    private readonly compassService: CompassService,
    private readonly personaService: PersonaService,
    @Optional() private readonly settingsService?: SettingsService,
  ) {}

  async discover(): Promise<DiscoverProspectsResult> {
    const profile = this.personaService.getAllProfiles()[0];
    const sourcesChecked: string[] = [];
    const candidates: Prospect[] = [];

    // 1. Vibe Prospecting / Explorium API (when configured)
    const exploriumKey =
      this.settingsService?.getResolvedSettings().explorium.exploriumApiKey ||
      process.env.EXPLORIUM_API_KEY?.trim() ||
      '';
    if (exploriumKey && profile) {
      sourcesChecked.push('EXPLORIUM');
      const expProspects = await this.discoverFromExplorium(exploriumKey, profile.candidateProfileId).catch((err) => {
        this.logger.warn(`Explorium prospecting failed: ${(err as Error).message}`);
        return [] as Prospect[];
      });
      candidates.push(...expProspects);
    }

    // 2. Hacker News "Who is hiring?" live official Algolia API (zero key required)
    sourcesChecked.push('HN_HIRING');
    const hnProspects = await this.discoverFromHnWhoIsHiring().catch((err) => {
      this.logger.warn(`HN Who is Hiring prospecting failed: ${(err as Error).message}`);
      return [] as Prospect[];
    });
    candidates.push(...hnProspects);

    // 3. Scout job descriptions with direct hiring/recruiter emails
    sourcesChecked.push('SCOUT_JOB');
    candidates.push(...this.discoverFromScoutJobs());

    // 4. GitHub public org members of top Scout-matched companies (bounded)
    if (profile) {
      sourcesChecked.push('GITHUB');
      const ghProspects = await this.discoverFromGithubOrgs(profile.candidateProfileId).catch((err) => {
        this.logger.warn(`GitHub org prospecting failed: ${(err as Error).message}`);
        return [] as Prospect[];
      });
      candidates.push(...ghProspects);
    }

    let discoveredCount = 0;
    const newlyAdded: Prospect[] = [];
    for (const c of candidates) {
      const { prospect, created } = this.outreachRepository.upsertProspect(c);
      if (created) {
        discoveredCount++;
        newlyAdded.push(prospect);
      }
    }

    const totalNewProspects = this.outreachRepository
      .listProspects()
      .filter((p) => p.status === 'NEW').length;

    this.logger.log(
      `Prospect discovery complete: +${discoveredCount} new (${candidates.length} candidates across ${sourcesChecked.join(', ')}), ${totalNewProspects} ready`,
    );

    return {
      discoveredCount,
      totalNewProspects,
      sourcesChecked,
      prospects: newlyAdded,
    };
  }

  importManualProspects(items: ManualProspectInput[], defaultSource: ProspectSource = 'MANUAL'): {
    importedCount: number;
    prospects: Prospect[];
  } {
    let importedCount = 0;
    const saved: Prospect[] = [];

    for (const item of items) {
      const email = this.cleanEmail(item.email);
      if (!email) continue;
      const cleanName = (item.name || '').trim() || this.inferNameFromEmail(email, item.companyName);
      const firstName = this.extractFirstName(cleanName);
      const techStack = item.techStack?.length
        ? item.techStack
        : this.extractTechStack(`${item.roleHiringFor ?? ''} ${item.contextSnippet ?? ''}`);
      const roleHiringFor = (item.roleHiringFor || 'Software Engineer').trim();
      const locationText = (item.locationText || 'United States').trim();
      const contextSnippet = (item.contextSnippet || '').trim();

      const prospect: Prospect = {
        prospectId: `prs_${randomUUID().slice(0, 12)}`,
        name: cleanName,
        firstName,
        email,
        title: (item.title || 'Hiring Manager').trim(),
        companyName: item.companyName.trim() || this.inferCompanyFromEmailDomain(email),
        companyUrl: item.companyUrl ?? null,
        roleHiringFor,
        locationText,
        techStack,
        contextSnippet,
        source: item.source ?? defaultSource,
        sourceUrl: item.sourceUrl ?? null,
        matchScore: this.scoreProspect({
          email,
          name: cleanName,
          roleHiringFor,
          locationText,
          techStack,
          contextSnippet,
        }),
        status: 'NEW',
        discoveredAtUtc: new Date().toISOString(),
      };

      const { prospect: stored, created } = this.outreachRepository.upsertProspect(prospect);
      if (created) importedCount++;
      saved.push(stored);
    }

    return { importedCount, prospects: saved };
  }

  importCsv(csvText: string): { importedCount: number; prospects: Prospect[] } {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return { importedCount: 0, prospects: [] };

    const headers = this.parseCsvLine(lines[0]!).map((h) => h.toLowerCase().trim());
    const col = (row: string[], ...names: string[]): string => {
      for (const n of names) {
        const idx = headers.findIndex((h) => h === n || h.includes(n));
        if (idx >= 0 && row[idx]) return row[idx]!.trim();
      }
      return '';
    };

    const items: ManualProspectInput[] = [];
    for (let i = 1; i < lines.length; i++) {
      const row = this.parseCsvLine(lines[i]!);
      const email = col(row, 'email', 'work_email', 'contact_email');
      if (!email) continue;
      const first = col(row, 'first_name', 'firstname');
      const last = col(row, 'last_name', 'lastname');
      const fullName = col(row, 'name', 'full_name', 'prospect_name') || `${first} ${last}`.trim();

      items.push({
        name: fullName,
        email,
        title: col(row, 'title', 'job_title', 'role_title') || 'Hiring Manager',
        companyName: col(row, 'company', 'company_name', 'organization') || this.inferCompanyFromEmailDomain(email),
        companyUrl: col(row, 'company_url', 'website', 'domain') || null,
        roleHiringFor: col(row, 'role', 'hiring_for', 'open_role') || 'Software Engineer',
        locationText: col(row, 'location', 'city') || 'United States',
        contextSnippet: col(row, 'notes', 'context', 'snippet', 'linkedin'),
        source: 'CSV_IMPORT',
        sourceUrl: col(row, 'linkedin', 'source_url', 'url') || null,
      });
    }

    return this.importManualProspects(items, 'CSV_IMPORT');
  }

  // ── Provider 1: Vibe Prospecting / Explorium REST API ────────────────────

  private async discoverFromExplorium(apiKey: string, profileId: string): Promise<Prospect[]> {
    const { matches } = this.compassService.scoreAllJobs(profileId);
    const eligibleMatches = matches.filter((m) =>
      this.isTargetSde12OrAiRole(m.jobTitle, `${m.jobTitle} ${m.locationText}`),
    );
    const uniqueCompanies = [...new Set(eligibleMatches.map((m) => m.companyName))].slice(0, 10);
    if (uniqueCompanies.length === 0) return [];

    const matchRes = await fetch('https://api.explorium.ai/v1/businesses/match', {
      method: 'POST',
      signal: AbortSignal.timeout(12_000),
      headers: { 'Content-Type': 'application/json', api_key: apiKey },
      body: JSON.stringify({
        businesses_to_match: uniqueCompanies.map((name) => ({ name })),
      }),
    });
    if (!matchRes.ok) {
      throw new Error(`Explorium businesses/match HTTP ${matchRes.status}`);
    }

    const matchData = (await matchRes.json()) as {
      matched_businesses?: Array<{ business_id?: string; input?: { name?: string } }>;
    };
    const bizIds = (matchData.matched_businesses ?? [])
      .map((b) => b.business_id)
      .filter((id): id is string => Boolean(id));
    if (bizIds.length === 0) return [];

    const fetchRes = await fetch('https://api.explorium.ai/v1/prospects/fetch', {
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json', api_key: apiKey },
      body: JSON.stringify({
        filters: {
          business_id: { values: bizIds.slice(0, 10) },
          job_title: {
            values: [
              'Engineering Manager',
              'VP of Engineering',
              'Head of Engineering',
              'Technical Recruiter',
              'CTO',
            ],
          },
        },
        size: 30,
      }),
    });
    if (!fetchRes.ok) {
      throw new Error(`Explorium prospects/fetch HTTP ${fetchRes.status}`);
    }

    const fetchData = (await fetchRes.json()) as {
      data?: Array<{
        prospect_id?: string;
        full_name?: string;
        first_name?: string;
        job_title?: string;
        company_name?: string;
        linkedin?: string;
      }>;
    };
    const rawProspects = fetchData.data ?? [];
    const prospectIds = rawProspects.map((p) => p.prospect_id).filter((id): id is string => Boolean(id));
    if (prospectIds.length === 0) return [];

    const enrichRes = await fetch('https://api.explorium.ai/v1/prospects/contacts_information/bulk_enrich', {
      method: 'POST',
      signal: AbortSignal.timeout(15_000),
      headers: { 'Content-Type': 'application/json', api_key: apiKey },
      body: JSON.stringify({ prospect_ids: prospectIds.slice(0, 30) }),
    });
    if (!enrichRes.ok) {
      throw new Error(`Explorium contacts bulk_enrich HTTP ${enrichRes.status}`);
    }

    const enrichData = (await enrichRes.json()) as {
      data?: Array<{
        prospect_id?: string;
        data?: { professional_email?: string; emails?: Array<{ address?: string }> };
      }>;
    };

    const emailById = new Map<string, string>();
    for (const row of enrichData.data ?? []) {
      const em = row.data?.professional_email || row.data?.emails?.[0]?.address;
      if (row.prospect_id && em) emailById.set(row.prospect_id, em);
    }

    const out: Prospect[] = [];
    for (const p of rawProspects) {
      if (!p.prospect_id) continue;
      const email = this.cleanEmail(emailById.get(p.prospect_id) ?? '');
      if (!email) continue;
      const companyName = p.company_name ?? 'Target Company';
      const matchingJob = eligibleMatches.find((m) => m.companyName.toLowerCase() === companyName.toLowerCase());
      if (!matchingJob) continue;

      out.push({
        prospectId: `prs_${randomUUID().slice(0, 12)}`,
        name: p.full_name ?? this.inferNameFromEmail(email, companyName),
        firstName: p.first_name ?? this.extractFirstName(p.full_name ?? ''),
        email,
        title: p.job_title ?? 'Engineering Leader',
        companyName,
        companyUrl: null,
        roleHiringFor: matchingJob.jobTitle,
        locationText: matchingJob.locationText || 'United States',
        techStack: [],
        contextSnippet: `Actively hiring for ${matchingJob.jobTitle} (${matchingJob.locationText})`,
        source: 'EXPLORIUM',
        sourceUrl: p.linkedin ?? matchingJob.applyUrl ?? null,
        matchScore: 95,
        status: 'NEW',
        discoveredAtUtc: new Date().toISOString(),
      });
    }

    return out;
  }

  // ── Provider 2: Hacker News "Who is hiring?" Official Algolia API ────────

  private async discoverFromHnWhoIsHiring(): Promise<Prospect[]> {
    const storiesRes = await fetch(
      'https://hn.algolia.com/api/v1/search_by_date?query=%22Who+is+hiring%22&tags=story,author_whoishiring&hitsPerPage=8',
      {
        signal: AbortSignal.timeout(10_000),
        headers: { 'User-Agent': 'Lunova-Outreach/0.1' },
      },
    );
    if (!storiesRes.ok) {
      throw new Error(`HN Algolia stories HTTP ${storiesRes.status}`);
    }
    const storiesData = (await storiesRes.json()) as { hits?: AlgoliaStoryHit[] };
    const stories = (storiesData.hits ?? [])
      .filter(
        (s) =>
          /ask hn:\s*who is hiring/i.test(s.title ?? '') &&
          !/who wants to be hired|freelancer/i.test(s.title ?? ''),
      )
      .slice(0, 3);
    if (stories.length === 0) return [];

    const allComments: AlgoliaCommentHit[] = [];
    for (const story of stories) {
      for (let page = 0; page < 4; page++) {
        const res = await fetch(
          `https://hn.algolia.com/api/v1/search?tags=comment,story_${story.objectID}&hitsPerPage=100&page=${page}`,
          {
            signal: AbortSignal.timeout(10_000),
            headers: { 'User-Agent': 'Lunova-Outreach/0.1' },
          },
        );
        if (!res.ok) break;
        const data = (await res.json()) as { hits?: AlgoliaCommentHit[] };
        const hits = data.hits ?? [];
        allComments.push(...hits);
        if (hits.length < 100) break;
      }
    }

    const out: Prospect[] = [];
    for (const comment of allComments) {
      const rawHtml = comment.comment_text ?? '';
      if (!rawHtml) continue;

      const text = this.decodeHnText(rawHtml);
      if (this.isJobSeekerComment(text)) continue;

      const email = this.extractEmailFromText(text);
      if (!email) continue;

      const firstLine = text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
      const pipeParts = firstLine.split('|').map((p) => p.trim()).filter(Boolean);
      if (pipeParts.length < 2) continue;

      const companyName = this.cleanCompanyName(pipeParts[0] ?? '', email);
      if (/^(location|remote|seeking|technologies|resume|résumé)\b/i.test(companyName)) continue;

      const locationText = this.extractLocationFromHnPost(pipeParts, text);
      if (!this.isUsOrUsRemoteLocation(locationText, firstLine, text)) continue;

      const roleHiringFor = this.extractRoleFromHnPost(pipeParts, text);
      if (!roleHiringFor) continue;
      if (!this.isTargetSde12OrAiRole(roleHiringFor, text, firstLine)) continue;

      const companyUrl = this.extractCompanyUrl(rawHtml, firstLine);
      const techStack = this.extractTechStack(text);
      const personInfo = this.extractPersonAndTitle(text, email, companyName);
      const contextSnippet = text.replace(/\s+/g, ' ').trim().slice(0, 520);

      out.push({
        prospectId: `prs_${randomUUID().slice(0, 12)}`,
        name: personInfo.name,
        firstName: personInfo.firstName,
        email,
        title: personInfo.title,
        companyName,
        companyUrl,
        roleHiringFor,
        locationText,
        techStack,
        contextSnippet,
        source: 'HN_HIRING',
        sourceUrl: `https://news.ycombinator.com/item?id=${comment.objectID}`,
        matchScore: this.scoreProspect({
          email,
          name: personInfo.name,
          roleHiringFor,
          locationText,
          techStack,
          contextSnippet,
        }),
        status: 'NEW',
        discoveredAtUtc: new Date().toISOString(),
      });
    }

    return out;
  }

  // ── Provider 3: Scout Open Job Descriptions ──────────────────────────────

  private discoverFromScoutJobs(): Prospect[] {
    const openJobs = this.scoutService.listOpenJobs();
    const out: Prospect[] = [];

    for (const job of openJobs) {
      if (!job.descriptionText) continue;
      if (!this.isUsOrUsRemoteLocation(job.locationText, job.locationText, job.locationText)) continue;
      if (!this.isTargetSde12OrAiRole(job.jobTitle, job.descriptionText)) continue;

      const email = this.extractEmailFromText(job.descriptionText);
      if (!email) continue;

      const techStack = this.extractTechStack(job.descriptionText);
      const person = this.extractPersonAndTitle(job.descriptionText, email, job.companyName);
      out.push({
        prospectId: `prs_${randomUUID().slice(0, 12)}`,
        name: person.name,
        firstName: person.firstName,
        email,
        title: person.title,
        companyName: job.companyName,
        companyUrl: null,
        roleHiringFor: job.jobTitle,
        locationText: job.locationText || 'United States',
        techStack,
        contextSnippet: job.descriptionText.slice(0, 450),
        source: 'SCOUT_JOB',
        sourceUrl: job.applyUrl,
        matchScore: this.scoreProspect({
          email,
          name: person.name,
          roleHiringFor: job.jobTitle,
          locationText: job.locationText,
          techStack,
          contextSnippet: job.descriptionText,
        }),
        status: 'NEW',
        discoveredAtUtc: new Date().toISOString(),
      });
    }

    return out;
  }

  // ── Provider 4: GitHub Public Org Engineering Leaders ────────────────────

  private async discoverFromGithubOrgs(profileId: string): Promise<Prospect[]> {
    const { matches } = this.compassService.scoreAllJobs(profileId);
    const topMatches = matches
      .filter((m) => this.isTargetSde12OrAiRole(m.jobTitle, `${m.jobTitle} ${m.locationText}`))
      .slice(0, 30);
    const orgMap = new Map<string, { org: string; company: string; role: string; location: string; url: string }>();

    for (const m of topMatches) {
      const slug = m.companyName.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!slug || orgMap.has(slug)) continue;
      orgMap.set(slug, {
        org: slug,
        company: m.companyName,
        role: m.jobTitle,
        location: m.locationText,
        url: m.applyUrl,
      });
      if (orgMap.size >= 4) break;
    }

    const out: Prospect[] = [];
    for (const info of orgMap.values()) {
      try {
        const membersRes = await fetch(
          `https://api.github.com/orgs/${encodeURIComponent(info.org)}/public_members?per_page=3`,
          {
            signal: AbortSignal.timeout(5000),
            headers: { 'User-Agent': 'Lunova-Outreach/0.1', Accept: 'application/vnd.github+json' },
          },
        );
        if (!membersRes.ok) continue;
        const members = (await membersRes.json()) as Array<{ login?: string }>;
        for (const mem of members.slice(0, 2)) {
          if (!mem.login) continue;
          const userRes = await fetch(`https://api.github.com/users/${encodeURIComponent(mem.login)}`, {
            signal: AbortSignal.timeout(5000),
            headers: { 'User-Agent': 'Lunova-Outreach/0.1', Accept: 'application/vnd.github+json' },
          });
          if (!userRes.ok) continue;
          const user = (await userRes.json()) as {
            name?: string | null;
            email?: string | null;
            bio?: string | null;
            html_url?: string;
            company?: string | null;
          };
          const email = this.cleanEmail(user.email ?? '');
          if (!email) continue;

          const name = (user.name || mem.login).trim();
          out.push({
            prospectId: `prs_${randomUUID().slice(0, 12)}`,
            name,
            firstName: this.extractFirstName(name),
            email,
            title: user.bio?.slice(0, 60) || 'Engineering Team Member',
            companyName: info.company,
            companyUrl: `https://github.com/${info.org}`,
            roleHiringFor: info.role,
            locationText: info.location || 'United States',
            techStack: this.extractTechStack(`${info.role} ${user.bio ?? ''}`),
            contextSnippet: `${info.company} has an open ${info.role} posting. GitHub bio: ${user.bio ?? 'Engineer at ' + info.company}`,
            source: 'GITHUB',
            sourceUrl: user.html_url ?? info.url,
            matchScore: this.scoreProspect({
              email,
              name,
              roleHiringFor: info.role,
              locationText: info.location,
              techStack: [],
              contextSnippet: user.bio ?? '',
            }),
            status: 'NEW',
            discoveredAtUtc: new Date().toISOString(),
          });
        }
      } catch {
        /* ignore org lookup failures */
      }
    }

    return out;
  }

  // ── Filtering & Parsing Helpers ──────────────────────────────────────────

  private isJobSeekerComment(text: string): boolean {
    const first200 = text.slice(0, 200).trim();
    if (/^(location|remote|technologies|résumé|resume|seeking|willing to relocate)\s*:/i.test(first200)) {
      return true;
    }
    if (/\b(seeking work|seeking freelancer|looking for my next role|available for hire)\b/i.test(text.slice(0, 300))) {
      return true;
    }
    return false;
  }

  private isTargetSde12OrAiRole(roleTitle: string, fullText: string, firstLine?: string): boolean {
    if (!roleTitle.trim()) return false;
    if (/\(product manager|not a full-stack|not an engineering/i.test(`${roleTitle} ${fullText.slice(0, 300)}`)) {
      return false;
    }

    const seniority = checkSeniority(roleTitle);
    if (!seniority.passes) return false;
    if (EXCLUDED_ROLE_RE.test(roleTitle)) return false;
    if (!TARGET_ROLE_RE.test(roleTitle)) return false;

    // Reject if the posting requires 5+ YOE without mentioning mid-level/2-3 YOE/multiple levels
    if (HIGH_YOE_RE.test(fullText) && !MID_LEVEL_ALLOWED_RE.test(fullText)) {
      return false;
    }

    // If first line lists only Senior/Staff/Lead/Founding/PM roles and no clean non-senior SWE/AI segment, reject
    if (firstLine) {
      const headlineNoParens = firstLine.replace(/\([^)]*\)/g, '');
      const hasOnlySeniorHeadline =
        /\b(senior|sr\.?|staff|principal|lead|founding|manager|director|product manager|project manager|tpm)\b/i.test(
          headlineNoParens,
        ) &&
        !/\b(sde\s*(?:i|ii|1|2)|junior|new grad|mid[\s-]?level|entry)\b/i.test(firstLine) &&
        !this.hasStandaloneNonSeniorRole(firstLine);
      if (hasOnlySeniorHeadline) return false;
    }

    return true;
  }

  private hasStandaloneNonSeniorRole(firstLine: string): boolean {
    const segments = firstLine
      .split(/[|,/•;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return segments.some(
      (seg) => TARGET_ROLE_RE.test(seg) && !EXCLUDED_ROLE_RE.test(seg) && checkSeniority(seg).passes,
    );
  }

  private isUsOrUsRemoteLocation(locationText: string, firstLine: string, fullText: string): boolean {
    const checkHeader = `${locationText} | ${firstLine}`;
    const hasNonUs = NON_US_LOC_RE.test(checkHeader);
    const hasUs = US_LOC_RE.test(`${checkHeader} ${fullText.slice(0, 400)}`);
    if (hasNonUs && !hasUs) return false;

    // Require either an explicit US indicator or unambiguous "Remote" (without non-US qualifier)
    if (hasUs) return true;
    if (/\bremote\b/i.test(checkHeader) && !hasNonUs) return true;
    return false;
  }

  private decodeHnText(html: string): string {
    return html
      .replace(/<a\s+[^>]*href=["']mailto:([^"']+)["'][^>]*>[\s\S]*?<\/a>/gi, ' $1 ')
      .replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, ' $2 ($1) ')
      .replace(/<p>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&#x27;|&#39;/gi, "'")
      .replace(/&#x2F;/gi, '/')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&nbsp;/gi, ' ')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  private extractEmailFromText(text: string): string | null {
    const normalized = text
      .replace(/\s*\[at\]\s*|\s*\(at\)\s*/gi, '@')
      .replace(/\s*\[dot\]\s*|\s*\(dot\)\s*/gi, '.')
      .replace(/\s+at\s+([a-z0-9.-]+)\s+dot\s+([a-z]{2,})/gi, '@$1.$2');

    const matches = normalized.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [];
    for (const raw of matches) {
      const cleaned = this.cleanEmail(raw);
      if (cleaned) return cleaned;
    }
    return null;
  }

  private cleanEmail(raw: string): string | null {
    const email = raw.trim().replace(/[.,;:)>]+$/, '').toLowerCase();
    const parts = email.split('@');
    if (parts.length !== 2) return null;
    const [local, domain] = parts;
    if (!local || !domain || !domain.includes('.')) return null;
    if (IGNORED_EMAIL_DOMAINS.has(domain)) return null;
    if (IGNORED_EXACT_LOCALS.has(local)) return null;
    if (IGNORED_LOCAL_SUBSTRINGS.some((sub) => local.includes(sub))) return null;
    if (/\.(png|jpg|jpeg|svg|gif|webp)$/i.test(domain)) return null;
    return email;
  }

  private cleanCompanyName(firstSegment: string, email: string): string {
    const stripped = firstSegment
      .replace(/\s*\(https?:\/\/[^)]+\)/g, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/^(we are|hiring at)\s+/i, '')
      .trim();
    if (stripped && stripped.length >= 2 && stripped.length <= 45) {
      return stripped;
    }
    return this.inferCompanyFromEmailDomain(email);
  }

  private inferCompanyFromEmailDomain(email: string): string {
    const domain = email.split('@')[1] ?? '';
    const base = domain.split('.')[0] ?? 'Company';
    if (['gmail', 'yahoo', 'outlook', 'hotmail', 'protonmail', 'icloud'].includes(base.toLowerCase())) {
      return 'Engineering Team';
    }
    return base.charAt(0).toUpperCase() + base.slice(1);
  }

  private extractCompanyUrl(rawHtml: string, firstLine: string): string | null {
    const match = rawHtml.match(/href=["'](https?:\/\/(?!news\.ycombinator\.com|mailto:)[^"']+)["']/i);
    if (match?.[1]) return match[1];
    const lineMatch = firstLine.match(/https?:\/\/\S+/i);
    return lineMatch?.[0]?.replace(/[),.;]+$/, '') ?? null;
  }

  private extractRoleFromHnPost(pipeParts: string[], text: string): string | null {
    // Check pipe-separated headline segments first for a clean non-senior SDE/AI role
    for (const part of pipeParts.slice(1, 5)) {
      const subRoles = part.split(/[,/•;]+/).map((s) => s.trim()).filter(Boolean);
      for (const sub of subRoles) {
        if (
          TARGET_ROLE_RE.test(sub) &&
          !EXCLUDED_ROLE_RE.test(sub) &&
          checkSeniority(sub).passes &&
          sub.length <= 70
        ) {
          return sub;
        }
      }
      if (
        TARGET_ROLE_RE.test(part) &&
        !EXCLUDED_ROLE_RE.test(part) &&
        checkSeniority(part).passes &&
        part.length <= 75
      ) {
        return part;
      }
    }

    // Search body text for clean SDE 1 / SDE 2 / AI Engineer / Software Engineer mentions
    const matches =
      text.match(
        /\b((?:Applied\s+AI|Agentic\s+AI|AI\s+Platform|AI\s+Software|LLM|GenAI|AI|Backend|Full[\s-]?Stack|Platform|Cloud|Systems|Product|Software)\s+Engineer(?:\s*(?:I|II|1|2))?|SDE\s*(?:I|II|1|2))\b/gi,
      ) ?? [];
    for (const m of matches) {
      if (!EXCLUDED_ROLE_RE.test(m) && checkSeniority(m).passes) {
        return m.trim();
      }
    }

    return null;
  }

  private extractLocationFromHnPost(pipeParts: string[], text: string): string {
    for (const part of pipeParts.slice(1, 5)) {
      if (/(remote|hybrid|onsite|seattle|san francisco|sf\b|nyc|new york|austin|boston|us\b|usa|united states)/i.test(part)) {
        return part.slice(0, 60);
      }
    }
    if (/\bremote\b/i.test(text)) return 'Remote';
    return 'United States';
  }

  private extractTechStack(text: string): string[] {
    const found: string[] = [];
    for (const kw of TECH_KEYWORDS) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
      if (re.test(text)) found.push(kw);
    }
    return found.slice(0, 8);
  }

  private extractPersonAndTitle(
    text: string,
    email: string,
    companyName: string,
  ): { name: string; firstName: string; title: string } {
    const introMatch = text.match(
      /\b(?:I['’]m|I am|reach out to|email|contact)\s+([A-Z][a-z]{1,18}(?:\s+[A-Z][a-z]{1,18})?)\b/,
    );
    const localPart = email.split('@')[0] ?? '';
    const isGenericAlias =
      /^(jobs?|hiring|careers?|recruiting|talent|team|founders?|hello|info|contact|eng|engineering|hr|people|apply|work)$/i.test(
        localPart,
      );

    let name = '';
    if (introMatch?.[1] && !/^(Looking|Hiring|We|Our|The|Software|Remote)$/i.test(introMatch[1])) {
      name = introMatch[1].trim();
    } else if (!isGenericAlias) {
      name = this.inferNameFromEmail(email, companyName);
    } else {
      name = `${companyName} Hiring Team`;
    }

    const firstName = isGenericAlias && !introMatch ? 'there' : this.extractFirstName(name);

    let title = 'Hiring Manager';
    if (/\b(cto|co-founder|cofounder|founder)\b/i.test(text)) title = 'Founder / CTO';
    else if (/\bvp of engineering|head of engineering\b/i.test(text)) title = 'Engineering Leader';
    else if (/\bengineering manager\b/i.test(text)) title = 'Engineering Manager';
    else if (/\brecruiter|talent\b/i.test(text)) title = 'Technical Recruiter';

    return { name, firstName, title };
  }

  private inferNameFromEmail(email: string, companyName: string): string {
    const local = (email.split('@')[0] ?? '').replace(/\+.*$/, '');
    if (/^[a-z]+[._-][a-z]+$/i.test(local)) {
      return local
        .split(/[._-]/)
        .map((s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase())
        .join(' ');
    }
    if (/^[a-z]{2,15}$/i.test(local)) {
      return local.charAt(0).toUpperCase() + local.slice(1).toLowerCase();
    }
    return `${companyName} Hiring Team`;
  }

  private extractFirstName(name: string): string {
    const first = name.trim().split(/\s+/)[0] ?? '';
    if (!first || /team|hiring/i.test(first)) return 'there';
    return first;
  }

  private scoreProspect(input: {
    email: string;
    name: string;
    roleHiringFor: string;
    locationText: string;
    techStack: string[];
    contextSnippet: string;
  }): number {
    let score = 45;
    const isPersonal = !input.name.toLowerCase().includes('team');
    if (isPersonal) score += 20;

    const profile = this.personaService.getAllProfiles()[0];
    const userSkills = profile
      ? new Set(
          this.personaService
            .getSkillEntries(profile.candidateProfileId)
            .map((s) => s.skillName.toLowerCase()),
        )
      : new Set<string>();

    const overlap =
      userSkills.size > 0
        ? input.techStack.filter((t) => userSkills.has(t.toLowerCase())).length
        : Math.min(2, input.techStack.length);
    score += Math.min(20, overlap * 5);

    const locLow = input.locationText.toLowerCase();
    const targetLocs = profile?.targetLocations ?? [];
    const locMatch =
      (profile?.isOpenToRemote !== false && /\bremote\b/i.test(locLow)) ||
      targetLocs.some((loc) => {
        const city = loc.split(',')[0]?.trim().toLowerCase() ?? '';
        return city.length > 2 && locLow.includes(city);
      });
    if (locMatch) {
      score += 10;
    }

    const targetTitles = profile?.targetJobTitles ?? [];
    const roleLow = input.roleHiringFor.toLowerCase();
    if (
      targetTitles.some((t) => roleLow.includes(t.toLowerCase())) ||
      /\bsoftware engineer|backend|full[\s-]?stack|ai engineer\b/i.test(roleLow)
    ) {
      score += 5;
    }

    return Math.min(100, score);
  }

  private parseCsvLine(line: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current);
    return result;
  }
}
