import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DatabaseService } from '../../database/database.service';
import { OracleService } from '../../oracle/services/oracle.service';
import { PersonaService } from '../../persona/services/persona.service';
import { ResumeParserService } from '../../persona/services/resume-parser.service';
import {
  Accomplishment,
  CoverLetterRecord,
  InterviewPrepItem,
  MarketRegionType,
  MarketTargetRecord,
  PrepStatus,
  ReferralRecord,
  ReferralStatus,
  ResumeTailorResult,
  SystemDiagnosticsSnapshot,
  TailoredStoryRecommendation,
  TargetCompanyRecord,
  TargetCompanyTier,
} from '../models/misc.models';
import { MiscRepository } from '../repositories/misc.repository';

function tokenizeTerms(text: string): Set<string> {
  const stop = new Set([
    'with', 'that', 'this', 'from', 'have', 'will', 'your', 'team', 'work',
    'experience', 'years', 'using', 'software', 'engineer', 'engineering',
    'about', 'skills', 'role', 'required', 'preferred',
  ]);
  const out = new Set<string>();
  for (const tok of (text ?? '').toLowerCase().match(/[a-z0-9+#.-]{2,}/g) ?? []) {
    if (!stop.has(tok) && tok.length >= 3) out.add(tok);
  }
  return out;
}

@Injectable()
export class MiscService {
  constructor(
    private readonly miscRepository: MiscRepository,
    private readonly dbService: DatabaseService,
    @Optional() private readonly personaService?: PersonaService,
    @Optional() private readonly resumeParser?: ResumeParserService,
    @Optional() private readonly oracleService?: OracleService,
  ) {}

  private resolveProfileId(explicit?: string): string {
    if (explicit?.trim()) return explicit.trim();
    return this.personaService?.getActiveProfile()?.candidateProfileId ?? '';
  }

  // ── Story Corpus / Accomplishments ──────────────────────────────────────────

  listAccomplishments(candidateProfileId?: string): Accomplishment[] {
    return this.miscRepository.listAccomplishments(candidateProfileId);
  }

  createAccomplishment(input: {
    candidateProfileId?: string;
    title: string;
    category?: string;
    situation?: string;
    task?: string;
    action?: string;
    result?: string;
    metrics?: string[];
    skills?: string[];
    companyName?: string | null;
  }): Accomplishment {
    const now = new Date().toISOString();
    return this.miscRepository.saveAccomplishment({
      accomplishmentId: `acc_${randomUUID().slice(0, 12)}`,
      candidateProfileId: this.resolveProfileId(input.candidateProfileId),
      title: input.title.trim(),
      category: input.category?.trim() || 'Engineering',
      situation: input.situation?.trim() ?? '',
      task: input.task?.trim() ?? '',
      action: input.action?.trim() ?? '',
      result: input.result?.trim() ?? '',
      metrics: input.metrics ?? [],
      skills: input.skills ?? [],
      companyName: input.companyName?.trim() || null,
      createdAtUtc: now,
      updatedAtUtc: now,
    });
  }

  updateAccomplishment(id: string, patch: Partial<Accomplishment>): Accomplishment {
    const existing = this.miscRepository.findAccomplishment(id);
    if (!existing) throw new NotFoundException(`Accomplishment ${id} not found`);
    return this.miscRepository.saveAccomplishment({
      ...existing,
      ...patch,
      accomplishmentId: id,
      updatedAtUtc: new Date().toISOString(),
    });
  }

  deleteAccomplishment(id: string): void {
    if (!this.miscRepository.deleteAccomplishment(id)) {
      throw new NotFoundException(`Accomplishment ${id} not found`);
    }
  }

  // ── Evidence-Grounded Resume Tailor ─────────────────────────────────────────

  tailorResumeForJob(input: {
    candidateProfileId?: string;
    jobTitle: string;
    descriptionText: string;
    resumeFileId?: string;
  }): ResumeTailorResult {
    const profileId = this.resolveProfileId(input.candidateProfileId);
    const resumes = profileId && this.personaService
      ? this.personaService.getResumeFiles(profileId)
      : [];

    const selectedResume =
      (input.resumeFileId
        ? resumes.find((r) => r.resumeFileId === input.resumeFileId)
        : undefined) ??
      resumes.find((r) => r.isDefault) ??
      resumes[0] ??
      null;

    const parser = this.resumeParser ?? new ResumeParserService();
    const corpusFallback =
      selectedResume?.extractedText ||
      (profileId && this.personaService
        ? [
            this.personaService.getActiveProfile()?.professionalSummary ?? '',
            ...this.personaService.getSkillEntries(profileId).map((s) => s.skillName),
            ...this.personaService
              .getWorkExperiences(profileId)
              .flatMap((w) => [w.jobTitle, w.companyName, ...w.responsibilitiesAndAchievements]),
          ].join('\n')
        : '');

    const ats = parser.computeAtsMatch(corpusFallback, input.jobTitle, input.descriptionText);

    // Rank user's own Story Corpus accomplishments by JD overlap (zero fabrication)
    const jdTerms = tokenizeTerms(`${input.jobTitle} ${input.descriptionText}`);
    const stories = this.listAccomplishments(profileId || undefined);

    const recommendedStories: TailoredStoryRecommendation[] = stories
      .map((story) => {
        const storyText = `${story.title} ${story.category} ${story.action} ${story.result} ${story.skills.join(' ')} ${story.metrics.join(' ')}`;
        const storyTerms = tokenizeTerms(storyText);
        const matchedTerms: string[] = [];
        for (const t of jdTerms) {
          if (storyTerms.has(t)) matchedTerms.push(t);
        }
        const relevanceScore =
          jdTerms.size > 0
            ? Math.min(100, Math.round((matchedTerms.length / Math.min(jdTerms.size, 12)) * 100))
            : 50;

        const bulletParts = [story.action || story.title, story.result, story.metrics[0]].filter(Boolean);
        return {
          accomplishmentId: story.accomplishmentId,
          title: story.title,
          category: story.category,
          relevanceScore,
          matchedTerms: matchedTerms.slice(0, 10),
          bullet: bulletParts.join(' — '),
          metrics: story.metrics,
        };
      })
      .sort((a, b) => b.relevanceScore - a.relevanceScore)
      .slice(0, 6);

    return {
      atsScore: ats.score,
      matchedTerms: ats.matchedTerms,
      missingTerms: ats.missingTerms,
      totalRequiredTerms: ats.totalRequiredTerms,
      resumeUsedLabel: selectedResume?.label ?? null,
      recommendedStories,
    };
  }

  // ── Grounded Cover Letter Studio ────────────────────────────────────────────

  listCoverLetters(candidateProfileId?: string): CoverLetterRecord[] {
    return this.miscRepository.listCoverLetters(candidateProfileId);
  }

  generateCoverLetter(input: {
    candidateProfileId?: string;
    companyName: string;
    jobTitle: string;
    jobDescription?: string;
  }): CoverLetterRecord {
    const profileId = this.resolveProfileId(input.candidateProfileId);
    const profile = profileId && this.personaService
      ? this.personaService.getProfileById(profileId)
      : this.personaService?.getActiveProfile() ?? null;

    const fullName = profile
      ? `${profile.firstName} ${profile.lastName}`.trim()
      : 'Candidate';
    const work = profile && this.personaService
      ? this.personaService.getWorkExperiences(profile.candidateProfileId)
      : [];
    const skills = profile && this.personaService
      ? this.personaService.getSkillEntries(profile.candidateProfileId).map((s) => s.skillName)
      : [];

    const tailored = this.tailorResumeForJob({
      candidateProfileId: profile?.candidateProfileId,
      jobTitle: input.jobTitle,
      descriptionText: input.jobDescription ?? '',
    });

    const roleLine = work[0]
      ? `In my recent role as ${work[0].jobTitle} at ${work[0].companyName}, I focused on ${work[0].responsibilitiesAndAchievements.slice(0, 2).join('; ') || 'shipping reliable production software'}.`
      : profile?.professionalSummary || `I bring hands-on experience aligned with the ${input.jobTitle} role.`;

    const storyLine = tailored.recommendedStories[0]
      ? `One highlight closely aligned with ${input.companyName}'s needs: ${tailored.recommendedStories[0].bullet}.`
      : '';

    const skillLine = skills.length > 0
      ? `My core toolkit includes ${skills.slice(0, 8).join(', ')}.`
      : '';

    const links = [
      profile?.linkedInProfileUrl ? `LinkedIn: ${profile.linkedInProfileUrl}` : null,
      profile?.githubProfileUrl ? `GitHub: ${profile.githubProfileUrl}` : null,
      profile?.personalWebsiteUrl ? `Portfolio: ${profile.personalWebsiteUrl}` : null,
    ].filter((v): v is string => Boolean(v));

    const content = [
      `Dear ${input.companyName} Hiring Team,`,
      '',
      `I am writing to apply for the ${input.jobTitle} position at ${input.companyName}.`,
      '',
      [roleLine, skillLine].filter(Boolean).join(' '),
      ...(storyLine ? ['', storyLine] : []),
      '',
      `Thank you for your time and consideration. I would welcome the chance to discuss how I can contribute to ${input.companyName}.`,
      '',
      'Sincerely,',
      fullName,
      ...(links.length ? links : []),
    ].join('\n');

    const now = new Date().toISOString();
    return this.miscRepository.saveCoverLetter({
      coverLetterId: `cl_${randomUUID().slice(0, 12)}`,
      candidateProfileId: profile?.candidateProfileId ?? profileId,
      companyName: input.companyName.trim(),
      jobTitle: input.jobTitle.trim(),
      jobDescription: input.jobDescription?.trim() ?? '',
      content,
      provider: 'grounded-template',
      createdAtUtc: now,
      updatedAtUtc: now,
    });
  }

  updateCoverLetter(id: string, patch: { content?: string; jobTitle?: string; companyName?: string }): CoverLetterRecord {
    const existing = this.miscRepository.findCoverLetter(id);
    if (!existing) throw new NotFoundException(`CoverLetter ${id} not found`);
    return this.miscRepository.saveCoverLetter({
      ...existing,
      ...patch,
      updatedAtUtc: new Date().toISOString(),
    });
  }

  deleteCoverLetter(id: string): void {
    if (!this.miscRepository.deleteCoverLetter(id)) {
      throw new NotFoundException(`CoverLetter ${id} not found`);
    }
  }

  // ── Referrals CRM ───────────────────────────────────────────────────────────

  listReferrals(candidateProfileId?: string): ReferralRecord[] {
    return this.miscRepository.listReferrals(candidateProfileId);
  }

  createReferral(input: {
    candidateProfileId?: string;
    contactName: string;
    contactEmail?: string | null;
    contactRole?: string | null;
    companyName: string;
    targetRole?: string;
    status?: ReferralStatus;
    notes?: string | null;
    linkedUrl?: string | null;
  }): ReferralRecord {
    const now = new Date().toISOString();
    return this.miscRepository.saveReferral({
      referralId: `ref_${randomUUID().slice(0, 12)}`,
      candidateProfileId: this.resolveProfileId(input.candidateProfileId),
      contactName: input.contactName.trim(),
      contactEmail: input.contactEmail?.trim() || null,
      contactRole: input.contactRole?.trim() || null,
      companyName: input.companyName.trim(),
      targetRole: input.targetRole?.trim() ?? '',
      status: input.status ?? 'DRAFTED',
      notes: input.notes?.trim() || null,
      linkedUrl: input.linkedUrl?.trim() || null,
      createdAtUtc: now,
      updatedAtUtc: now,
    });
  }

  updateReferral(id: string, patch: Partial<ReferralRecord>): ReferralRecord {
    const existing = this.miscRepository.findReferral(id);
    if (!existing) throw new NotFoundException(`Referral ${id} not found`);
    return this.miscRepository.saveReferral({
      ...existing,
      ...patch,
      referralId: id,
      updatedAtUtc: new Date().toISOString(),
    });
  }

  deleteReferral(id: string): void {
    if (!this.miscRepository.deleteReferral(id)) {
      throw new NotFoundException(`Referral ${id} not found`);
    }
  }

  // ── Target Companies ────────────────────────────────────────────────────────

  listTargetCompanies(candidateProfileId?: string): TargetCompanyRecord[] {
    return this.miscRepository.listTargetCompanies(candidateProfileId);
  }

  createTargetCompany(input: {
    candidateProfileId?: string;
    companyName: string;
    tier?: TargetCompanyTier;
    maxApplications?: number;
    careersUrl?: string | null;
    notes?: string | null;
  }): TargetCompanyRecord {
    const now = new Date().toISOString();
    return this.miscRepository.saveTargetCompany({
      targetCompanyId: `tc_${randomUUID().slice(0, 12)}`,
      candidateProfileId: this.resolveProfileId(input.candidateProfileId),
      companyName: input.companyName.trim(),
      tier: input.tier ?? 'TIER_1',
      maxApplications: Math.max(1, Number(input.maxApplications ?? 3)),
      careersUrl: input.careersUrl?.trim() || null,
      notes: input.notes?.trim() || null,
      createdAtUtc: now,
      updatedAtUtc: now,
    });
  }

  updateTargetCompany(id: string, patch: Partial<TargetCompanyRecord>): TargetCompanyRecord {
    const existing = this.miscRepository.findTargetCompany(id);
    if (!existing) throw new NotFoundException(`TargetCompany ${id} not found`);
    return this.miscRepository.saveTargetCompany({
      ...existing,
      ...patch,
      targetCompanyId: id,
      updatedAtUtc: new Date().toISOString(),
    });
  }

  deleteTargetCompany(id: string): void {
    if (!this.miscRepository.deleteTargetCompany(id)) {
      throw new NotFoundException(`TargetCompany ${id} not found`);
    }
  }

  // ── Markets & Regional Playbooks ────────────────────────────────────────────

  listMarkets(candidateProfileId?: string): MarketTargetRecord[] {
    return this.miscRepository.listMarkets(candidateProfileId);
  }

  createMarket(input: {
    candidateProfileId?: string;
    name: string;
    regionType?: MarketRegionType;
    locations?: string[];
    maxPostingAgeDays?: number;
    visaNotes?: string | null;
    notes?: string | null;
  }): MarketTargetRecord {
    const now = new Date().toISOString();
    return this.miscRepository.saveMarket({
      marketTargetId: `mkt_${randomUUID().slice(0, 12)}`,
      candidateProfileId: this.resolveProfileId(input.candidateProfileId),
      name: input.name.trim(),
      regionType: input.regionType ?? 'DOMESTIC',
      locations: input.locations ?? [],
      maxPostingAgeDays: Math.max(1, Number(input.maxPostingAgeDays ?? 30)),
      visaNotes: input.visaNotes?.trim() || null,
      notes: input.notes?.trim() || null,
      createdAtUtc: now,
      updatedAtUtc: now,
    });
  }

  updateMarket(id: string, patch: Partial<MarketTargetRecord>): MarketTargetRecord {
    const existing = this.miscRepository.findMarket(id);
    if (!existing) throw new NotFoundException(`MarketTarget ${id} not found`);
    return this.miscRepository.saveMarket({
      ...existing,
      ...patch,
      marketTargetId: id,
      updatedAtUtc: new Date().toISOString(),
    });
  }

  deleteMarket(id: string): void {
    if (!this.miscRepository.deleteMarket(id)) {
      throw new NotFoundException(`MarketTarget ${id} not found`);
    }
  }

  // ── Interview Prep Checklist ────────────────────────────────────────────────

  listPrepItems(candidateProfileId?: string): InterviewPrepItem[] {
    return this.miscRepository.listPrepItems(candidateProfileId);
  }

  createPrepItem(input: {
    candidateProfileId?: string;
    category?: string;
    topic: string;
    companyName?: string | null;
    status?: PrepStatus;
    notes?: string | null;
    linkedAccomplishmentIds?: string[];
  }): InterviewPrepItem {
    const now = new Date().toISOString();
    return this.miscRepository.savePrepItem({
      prepItemId: `prep_${randomUUID().slice(0, 12)}`,
      candidateProfileId: this.resolveProfileId(input.candidateProfileId),
      category: input.category?.trim() || 'Behavioral',
      topic: input.topic.trim(),
      companyName: input.companyName?.trim() || null,
      status: input.status ?? 'TODO',
      notes: input.notes?.trim() || null,
      linkedAccomplishmentIds: input.linkedAccomplishmentIds ?? [],
      createdAtUtc: now,
      updatedAtUtc: now,
    });
  }

  updatePrepItem(id: string, patch: Partial<InterviewPrepItem>): InterviewPrepItem {
    const existing = this.miscRepository.findPrepItem(id);
    if (!existing) throw new NotFoundException(`InterviewPrepItem ${id} not found`);
    return this.miscRepository.savePrepItem({
      ...existing,
      ...patch,
      prepItemId: id,
      updatedAtUtc: new Date().toISOString(),
    });
  }

  deletePrepItem(id: string): void {
    if (!this.miscRepository.deletePrepItem(id)) {
      throw new NotFoundException(`InterviewPrepItem ${id} not found`);
    }
  }

  // ── Diagnostics & Lease Management ──────────────────────────────────────────

  getDiagnostics(): SystemDiagnosticsSnapshot {
    const snap = this.miscRepository.getDiagnosticsSnapshot();
    return {
      ...snap,
      agentProviders: this.oracleService?.getProviderStatus(),
    };
  }

  releaseLease(claimKey: string): { released: boolean } {
    this.dbService.releaseApplicationClaim(decodeURIComponent(claimKey));
    return { released: true };
  }
}
