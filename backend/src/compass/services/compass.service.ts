import { Injectable } from '@nestjs/common';
import { PersonaService } from '../../persona/services/persona.service';
import { selectBestProfileForJob } from '../../persona/utils/profile-matcher.util';
import { ScoutService } from '../../scout/services/scout.service';
import { COMPASS_CONFIG } from '../config/compass.config';
import { CompassMatch, CompassMatchesResult } from '../models/compass-match.model';
import { scoreLocation } from '../utils/location-scorer.util';
import { checkSeniority, scoreSeniority } from '../utils/seniority-filter.util';
import { scoreTitle } from '../utils/title-scorer.util';

// User-specified blocklist — apply to these companies manually (MAANG + Stripe + Twitter)
const USER_BLOCKLIST_COMPANIES = new Set([
  'google', 'alphabet', 'youtube', 'deepmind',
  'apple',
  'amazon', 'aws',
  'netflix',
  'meta', 'facebook', 'instagram', 'whatsapp',
  'microsoft', 'linkedin', 'github',
  'stripe',
  'twitter', 'x.com',
]);

// Aggregator hosts — these are link pages, not forms. CareerOS UNAPPLYABLE_LISTING_HOSTS
const AGGREGATOR_HOSTS = new Set([
  'www.indeed.com', 'indeed.com', 'uk.indeed.com', 'in.indeed.com',
  'www.linkedin.com', 'linkedin.com',
  'www.glassdoor.com', 'glassdoor.com',
  'www.ziprecruiter.com', 'ziprecruiter.com',
  'himalayas.app', 'www.himalayas.app',
  'jobicy.com', 'www.jobicy.com',
  'remoteok.com', 'remoteok.io',
  'weworkremotely.com', 'www.weworkremotely.com',
  'news.ycombinator.com',
  'builtin.com', 'www.builtin.com',
]);

// Defense, ITAR, aerospace, space, and hardware-centric companies (require US citizenship / hardware background)
const ITAR_COMPANIES = new Set([
  'spacex', 'lockheed', 'northrop', 'raytheon', 'boeing', 'general dynamics',
  'l3harris', 'bae systems', 'leidos', 'saic', 'booz allen', 'caci', 'mantech',
  'anduril', 'palantir', 'shield ai', 'blue origin', 'stoke space', 'leolabs',
  'voyager', 'astronics', 'harbinger', 'redwood materials', 'glydways',
  'relativity space', 'rocket lab', 'firefly aerospace', 'astra space',
  'joby aviation', 'archer aviation', 'wisk', 'boom supersonic', 'hadrian',
  'saronic', 'epirus', 'skydio', 'zipline', 'loft orbital', 'planet labs',
  'varda', 'impulse space', 'apex space', 'true anomaly', 'morse corp',
  'sierra nevada', 'kratos', 'aerojet', 'textron', 'collins aerospace',
  'pratt & whitney', 'huntington ingalls', 'mitre', 'aerospace corporation',
  'draper', 'peraton', 'parsons', 'amentum', 'v2x', 'general atomics',
  'elbit', 'thales', 'leonardo drs', 'curtiss-wright', 'moog', 'rtx',
  'maxar', 'blacksky', 'hawkeye 360', 'capella space', 'turion space',
  'muon space', 'k2 space', 'vast space', 'axiom space', 'intuitive machines',
  'astrobotic', 'sierra space', 'virgin galactic', 'slingshot aerospace',
  'castelion', 'mach industries', 'chaos industries', 'rebellion defense',
  'vannevar labs', 'second front', 'govini', 'onebrief', 'battelle',
  'sandia', 'los alamos', 'lawrence livermore', 'oak ridge', 'jpl',
]);

// Hardware, silicon, firmware, defense-clearance, pure-network, and pure-MLE titles
const EXCLUDED_DOMAIN_TITLE_RE =
  /\b(hardware|silicon|asic|fpga|pcb|pcba|mechanical|electrical|optical|photonics|rf\s+engineer|avionics|propulsion|aerospace|satellite|spacecraft|thermal\s+engineer|structural\s+engineer|manufacturing\s+engineer|industrial\s+engineer|controls\s+engineer|mechatronics|firmware|embedded\s+(?:software|systems)?\s*engineer|verilog|rtl\s+design|physical\s+design|chip\s+design|packaging\s+engineer|power\s+electronics|battery\s+engineer|cell\s+engineer|materials\s+engineer|clearance|ts\/sci|secret\s+clearance|itar|network\s+engineer|machine\s+learning\s+engineer|\bmle\b)\b/i;

// Explicit citizenship / clearance / no-sponsorship statements in job description
const CLEARANCE_OR_NO_SPONSOR_DESC_RE =
  /\b(must be a u\.?s\.?\s+citizen|u\.?s\.?\s+citizenship\s+(?:is\s+)?required|active\s+(?:top\s+)?secret\s+(?:security\s+)?clearance|ts\/sci|itar\s+(?:compliance|regulated|controlled)|export\s+control\s+(?:laws|regulations|requirement)|unable to sponsor|cannot sponsor|will not sponsor|does not sponsor|not\s+(?:currently\s+)?able\s+to\s+(?:sponsor|provide\s+immigration\s+support)|no\s+visa\s+sponsorship)\b/i;

// Companies that timeout Playwright reliably (from CareerOS observed list)
const TIMEOUT_BLOCKLIST = new Set([
  'roblox', 'okta', 'auth0',
]);

function isAggregatorUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return AGGREGATOR_HOSTS.has(host);
  } catch { return false; }
}

function isUserBlocklisted(companyName: string): boolean {
  const lower = companyName.toLowerCase();
  return [...USER_BLOCKLIST_COMPANIES].some((kw) => lower.includes(kw));
}

function isItarCompany(companyName: string): boolean {
  const lower = companyName.toLowerCase();
  return [...ITAR_COMPANIES].some((kw) => lower.includes(kw));
}

function isTimeoutCompany(companyName: string): boolean {
  const lower = companyName.toLowerCase();
  return [...TIMEOUT_BLOCKLIST].some((kw) => lower.includes(kw));
}

const NON_US_REGION_RE =
  /\b(emea|apac|latam|dach|iberia|europe|eu|canada|united kingdom|uk|england|scotland|india|australia|new zealand|germany|deutschland|france|spain|italy|netherlands|ireland|poland|israel|japan|korea|china|taiwan|singapore|philippines|brazil|mexico|colombia|argentina|chile|peru|costa rica|sweden|denmark|switzerland|schweiz|norway|finland|belgium|austria|österreich|romania|ukraine|czech|hungary|bulgaria|serbia|greece|croatia|estonia|latvia|lithuania|slovakia|slovenia|south africa|uae|dubai|esp|gbr|deu|fra|ind|can|aus|sgp|mex|col|bra|london|berlin|munich|münchen|frankfurt|hamburg|cologne|köln|stuttgart|düsseldorf|toronto|vancouver|montreal|ontario|quebec|amsterdam|dublin|paris|madrid|barcelona|lisbon|sofia|bangalore|bengaluru|hyderabad|pune|mumbai|sydney|melbourne|tel aviv|warsaw|krakow|budapest|prague|bucharest|stockholm|zurich|zürich|geneva|basel|bern|vienna|wien|tokyo|seoul|manila|bogota|sao paulo|buenos aires|mexico city)\b/i;

const EXPLICIT_US_LOCATION_RE =
  /\b(united states|usa|u\.s\.a?\.?|california|new york|seattle|redmond|san francisco|austin|boston|chicago|denver|texas|virginia|massachusetts|washington|remote\s*[-–—]\s*us|us\s+remote)\b|,\s*(ca|ny|wa|tx|ma|il|co|va|ga|nc|nj|pa|fl|az|or|ut|mn|oh|mi|md|dc)\b/i;

function isNonUsLocation(locationText: string, jobTitle = ''): boolean {
  if (jobTitle && NON_US_REGION_RE.test(jobTitle)) return true;
  if (!locationText) return false;
  if (NON_US_REGION_RE.test(locationText)) {
    // Reject unless the location string explicitly includes a US office/country/state
    return !EXPLICIT_US_LOCATION_RE.test(locationText);
  }
  return false;
}

@Injectable()
export class CompassService {
  constructor(
    private readonly personaService: PersonaService,
    private readonly scoutService: ScoutService,
  ) {}

  private static readonly MAX_POST_AGE_DAYS = 60;
  private static readonly CACHE_TTL_MS = 60_000;
  private readonly matchCache = new Map<string, { expiresAt: number; result: CompassMatchesResult }>();

  scoreAllJobs(candidateProfileId: string, boardSlug?: string): CompassMatchesResult {
    const profile = this.personaService.getProfileById(candidateProfileId);
    const allProfiles = this.personaService.getAllProfiles();
    const openJobs = this.scoutService.listOpenJobs(boardSlug);
    const profileTs = profile.lastUpdatedAtUtc ? new Date(profile.lastUpdatedAtUtc).getTime() : 0;
    const cacheKey = `${candidateProfileId}:${boardSlug ?? ''}:${openJobs.length}:${profileTs}`;
    const cached = this.matchCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.result;
    }

    const now = new Date();
    const cutoffMs = CompassService.MAX_POST_AGE_DAYS * 24 * 60 * 60 * 1000;
    const matches: CompassMatch[] = [];

    for (const job of openJobs) {
      // ── Hard filters (no score computed) ──────────────────────────────────

      // Skip aggregator link pages (can't apply directly)
      if (isAggregatorUrl(job.applyUrl)) continue;

      // Skip user-specified manual companies (MAANG + Stripe + Twitter)
      if (isUserBlocklisted(job.companyName)) continue;

      // Skip ITAR defense / aerospace / hardware companies (require US citizenship or hardware background)
      if (isItarCompany(job.companyName)) continue;

      // Skip hardware / firmware / aerospace / clearance / pure-network / pure-MLE titles
      if (EXCLUDED_DOMAIN_TITLE_RE.test(job.jobTitle)) continue;

      // Skip descriptions explicitly requiring US citizenship, security clearance, ITAR, or refusing visa sponsorship
      if (job.descriptionText && CLEARANCE_OR_NO_SPONSOR_DESC_RE.test(job.descriptionText)) continue;

      // Skip known Playwright-timeout companies
      if (isTimeoutCompany(job.companyName)) continue;

      // Skip non-US postings (candidate only targets US roles).
      if (isNonUsLocation(job.locationText, job.jobTitle)) continue;

      // Skip stale listings (CareerOS DEFAULT_MAX_POST_AGE_DAYS = 7)
      if (job.postedAtUtc) {
        const ageMs = now.getTime() - new Date(job.postedAtUtc).getTime();
        if (ageMs > cutoffMs) continue;
      }

      // Skip over-seniority / management / non-full-time
      const seniorityCheck = checkSeniority(job.jobTitle);
      if (!seniorityCheck.passes) continue;

      // Skip non-tech roles (scoreTitle returns 0)
      const titleScore = scoreTitle(job.jobTitle, profile.targetJobTitles);
      if (titleScore === 0) continue;

      const locationScore = scoreLocation(job.locationText, profile.targetLocations, profile.isOpenToRemote);
      const seniorityScore = scoreSeniority(job.jobTitle, profile.targetJobTitles);

      // Max possible: titleScore(50) + locationScore(30) + seniorityScore(20) = 100
      const matchScore = Math.min(100, titleScore + locationScore + seniorityScore);
      if (matchScore < COMPASS_CONFIG.minimumMatchScore) continue;

      const profileMatch = selectBestProfileForJob(
        {
          jobTitle: job.jobTitle,
          departmentName: job.departmentName,
          descriptionText: job.descriptionText,
          companyName: job.companyName,
        },
        allProfiles,
      );

      matches.push({
        jobListingId: job.jobListingId,
        candidateProfileId,
        companyName: job.companyName,
        jobTitle: job.jobTitle,
        locationText: job.locationText,
        departmentName: job.departmentName,
        applyUrl: job.applyUrl,
        matchScore,
        titleScore,
        locationScore,
        seniorityScore,
        recommendedProfileLabel: profileMatch.label,
        recommendedProfileId: profileMatch.profileId,
        recommendedProfileReason: profileMatch.reason,
        scoredAtUtc: now,
      });
    }

    matches.sort((a, b) => b.matchScore - a.matchScore);

    const result: CompassMatchesResult = {
      candidateProfileId,
      totalJobsScanned: openJobs.length,
      totalPassed: matches.length,
      matches,
    };
    if (this.matchCache.size > 20) {
      this.matchCache.clear();
    }
    this.matchCache.set(cacheKey, {
      expiresAt: Date.now() + CompassService.CACHE_TTL_MS,
      result,
    });
    return result;
  }

  scoreOneJob(candidateProfileId: string, jobListingId: string): CompassMatch | null {
    const profile = this.personaService.getProfileById(candidateProfileId);
    const allProfiles = this.personaService.getAllProfiles();
    const job = this.scoutService.getJobById(jobListingId);
    const now = new Date();

    if (isAggregatorUrl(job.applyUrl)) return null;
    if (isItarCompany(job.companyName)) return null;
    if (isNonUsLocation(job.locationText, job.jobTitle)) return null;

    const seniorityCheck = checkSeniority(job.jobTitle);
    if (!seniorityCheck.passes) return null;

    const titleScore = scoreTitle(job.jobTitle, profile.targetJobTitles);
    if (titleScore === 0) return null;

    const locationScore = scoreLocation(job.locationText, profile.targetLocations, profile.isOpenToRemote);
    const seniorityScore = scoreSeniority(job.jobTitle, profile.targetJobTitles);
    const matchScore = titleScore + locationScore + seniorityScore;

    const profileMatch = selectBestProfileForJob(
      {
        jobTitle: job.jobTitle,
        departmentName: job.departmentName,
        descriptionText: job.descriptionText,
        companyName: job.companyName,
      },
      allProfiles,
    );

    return {
      jobListingId: job.jobListingId,
      candidateProfileId,
      companyName: job.companyName,
      jobTitle: job.jobTitle,
      locationText: job.locationText,
      departmentName: job.departmentName,
      applyUrl: job.applyUrl,
      matchScore,
      titleScore,
      locationScore,
      seniorityScore,
      recommendedProfileLabel: profileMatch.label,
      recommendedProfileId: profileMatch.profileId,
      recommendedProfileReason: profileMatch.reason,
      scoredAtUtc: now,
    };
  }
}
