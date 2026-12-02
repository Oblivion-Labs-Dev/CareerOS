import { Injectable } from '@nestjs/common';
import { CandidateProfile } from '../../persona/models/candidate-profile.model';
import { PersonaService } from '../../persona/services/persona.service';
import { ScoutService } from '../../scout/services/scout.service';
import { COMPASS_CONFIG } from '../config/compass.config';
import { CompassMatch, CompassMatchesResult } from '../models/compass-match.model';
import { scoreLocation } from '../utils/location-scorer.util';
import { scoreRoleShape } from '../utils/role-shape-scorer.util';
import { checkSeniority, scoreSeniority } from '../utils/seniority-filter.util';
import { scoreTitle } from '../utils/title-scorer.util';

// Aggregator hosts — link pages, not direct application forms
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

// Defense/ITAR contractors — require US citizenship / clearance
const ITAR_COMPANIES = new Set([
  'spacex', 'lockheed', 'northrop', 'raytheon', 'boeing', 'general dynamics',
  'l3harris', 'bae systems', 'leidos', 'saic', 'booz allen', 'caci', 'mantech',
]);

function isAggregatorUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return AGGREGATOR_HOSTS.has(host);
  } catch {
    return false;
  }
}

function isExcludedByUser(companyName: string, profile: CandidateProfile): boolean {
  const excluded = profile.excludedCompanies ?? [];
  if (excluded.length === 0) return false;
  const lower = companyName.toLowerCase();
  return excluded.some((kw) => kw.trim() && lower.includes(kw.trim().toLowerCase()));
}

function isItarCompany(companyName: string): boolean {
  const lower = companyName.toLowerCase();
  return [...ITAR_COMPANIES].some((kw) => lower.includes(kw));
}

function shouldFilterItar(profile: CandidateProfile): boolean {
  if (profile.workAuthorization?.requiresVisaSponsorship === true) return true;
  const cit = (profile.workAuthorization?.citizenshipStatus ?? '').toLowerCase();
  if (cit && !cit.includes('us citizen') && !cit.includes('citizen')) return true;
  return false;
}

const NON_US_REGION_RE =
  /\b(emea|apac|latam|iberia|europe|eu|canada|united kingdom|uk|england|scotland|india|australia|new zealand|germany|france|spain|italy|netherlands|ireland|poland|israel|japan|korea|china|taiwan|singapore|philippines|brazil|mexico|colombia|argentina|chile|peru|costa rica|sweden|denmark|switzerland|norway|finland|belgium|austria|portugal|romania|ukraine|czech|hungary|bulgaria|serbia|greece|croatia|estonia|latvia|lithuania|slovakia|slovenia|south africa|uae|dubai|london|berlin|munich|toronto|vancouver|montreal|amsterdam|dublin|paris|madrid|barcelona|lisbon|bangalore|bengaluru|hyderabad|pune|mumbai|sydney|melbourne|tel aviv|warsaw|stockholm|zurich|tokyo|seoul|manila|bogota|sao paulo)\b/i;

const EXPLICIT_US_LOCATION_RE =
  /\b(united states|usa|u\.s\.a?\.?|california|new york|seattle|redmond|san francisco|austin|boston|chicago|denver|texas|virginia|massachusetts|washington|remote\s*[-–—]\s*us|us\s+remote)\b|,\s*(ca|ny|wa|tx|ma|il|co|va|ga|nc|nj|pa|fl|az|or|ut|mn|oh|mi|md|dc)\b/i;

function isIncompatibleCountry(locationText: string, jobTitle: string, profile: CandidateProfile): boolean {
  if (profile.locationCountryCode !== 'US') return false;
  if (jobTitle && NON_US_REGION_RE.test(jobTitle)) return true;
  if (!locationText) return false;
  if (NON_US_REGION_RE.test(locationText)) {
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

  private buildCandidateCorpus(candidateProfileId: string, profile: CandidateProfile): {
    skills: string[];
    corpus: string;
  } {
    const skillEntries = this.personaService.getSkillEntries(candidateProfileId);
    const work = this.personaService.getWorkExperiences(candidateProfileId);
    const projects = this.personaService.getProjectEntries(candidateProfileId);
    const resumes = this.personaService.getResumeFiles(candidateProfileId);

    const skills = skillEntries.map((s) => s.skillName);
    const corpus = [
      profile.professionalSummary ?? '',
      ...profile.targetJobTitles,
      ...work.flatMap((w) => [w.jobTitle, ...w.responsibilitiesAndAchievements]),
      ...projects.flatMap((p) => [p.projectName, p.projectDescription, ...p.technologiesUsed]),
      ...resumes.map((r) => r.extractedText ?? ''),
    ]
      .filter(Boolean)
      .join('\n');

    return { skills, corpus };
  }

  scoreAllJobs(candidateProfileId: string, boardSlug?: string): CompassMatchesResult {
    const profile = this.personaService.getProfileById(candidateProfileId);
    const openJobs = this.scoutService.listOpenJobs(boardSlug);
    const { skills, corpus } = this.buildCandidateCorpus(candidateProfileId, profile);
    const now = new Date();
    const cutoffMs = CompassService.MAX_POST_AGE_DAYS * 24 * 60 * 60 * 1000;
    const filterItar = shouldFilterItar(profile);
    const matches: CompassMatch[] = [];

    for (const job of openJobs) {
      if (isAggregatorUrl(job.applyUrl)) continue;
      if (isExcludedByUser(job.companyName, profile)) continue;
      if (filterItar && isItarCompany(job.companyName)) continue;
      if (isIncompatibleCountry(job.locationText, job.jobTitle, profile)) continue;

      if (job.postedAtUtc) {
        const ageMs = now.getTime() - new Date(job.postedAtUtc).getTime();
        if (ageMs > cutoffMs) continue;
      }

      const seniorityCheck = checkSeniority(job.jobTitle, profile);
      if (!seniorityCheck.passes) continue;

      const titleScore = scoreTitle(job.jobTitle, profile.targetJobTitles);
      if (titleScore === 0) continue;

      const shape = scoreRoleShape({
        jobTitle: job.jobTitle,
        descriptionText: job.descriptionText,
        profile,
        candidateSkills: skills,
        candidateCorpus: corpus,
      });

      // Weighted 100-point composite combining Role-Shape + Title + Location + Seniority
      const locationScore = scoreLocation(job.locationText, profile.targetLocations, profile.isOpenToRemote);
      const seniorityScore = scoreSeniority(job.jobTitle, profile.targetJobTitles, profile);
      const titleNorm = Math.round((titleScore / 50) * 15);
      const locNorm = Math.round((locationScore / 30) * 15);

      const matchScore = Math.min(
        100,
        shape.roleAffinityScore + shape.skillCoverageScore + titleNorm + locNorm + seniorityScore,
      );
      if (matchScore < COMPASS_CONFIG.minimumMatchScore) continue;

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
        roleFamily: shape.roleFamily,
        roleAffinityScore: shape.roleAffinityScore,
        skillCoverageScore: shape.skillCoverageScore,
        matchedSkills: shape.matchedSkills,
        missingSkills: shape.missingSkills,
        scoredAtUtc: now,
      });
    }

    matches.sort((a, b) => b.matchScore - a.matchScore);

    return {
      candidateProfileId,
      totalJobsScanned: openJobs.length,
      totalPassed: matches.length,
      matches,
    };
  }

  scoreOneJob(candidateProfileId: string, jobListingId: string): CompassMatch | null {
    const profile = this.personaService.getProfileById(candidateProfileId);
    const job = this.scoutService.getJobById(jobListingId);
    const now = new Date();

    if (isAggregatorUrl(job.applyUrl)) return null;
    if (isExcludedByUser(job.companyName, profile)) return null;
    if (shouldFilterItar(profile) && isItarCompany(job.companyName)) return null;
    if (isIncompatibleCountry(job.locationText, job.jobTitle, profile)) return null;

    const seniorityCheck = checkSeniority(job.jobTitle, profile);
    if (!seniorityCheck.passes) return null;

    const titleScore = scoreTitle(job.jobTitle, profile.targetJobTitles);
    if (titleScore === 0) return null;

    const { skills, corpus } = this.buildCandidateCorpus(candidateProfileId, profile);
    const shape = scoreRoleShape({
      jobTitle: job.jobTitle,
      descriptionText: job.descriptionText,
      profile,
      candidateSkills: skills,
      candidateCorpus: corpus,
    });

    const locationScore = scoreLocation(job.locationText, profile.targetLocations, profile.isOpenToRemote);
    const seniorityScore = scoreSeniority(job.jobTitle, profile.targetJobTitles, profile);
    const titleNorm = Math.round((titleScore / 50) * 15);
    const locNorm = Math.round((locationScore / 30) * 15);

    const matchScore = Math.min(
      100,
      shape.roleAffinityScore + shape.skillCoverageScore + titleNorm + locNorm + seniorityScore,
    );
    if (matchScore < COMPASS_CONFIG.minimumMatchScore) return null;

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
      roleFamily: shape.roleFamily,
      roleAffinityScore: shape.roleAffinityScore,
      skillCoverageScore: shape.skillCoverageScore,
      matchedSkills: shape.matchedSkills,
      missingSkills: shape.missingSkills,
      scoredAtUtc: now,
    };
  }
}
