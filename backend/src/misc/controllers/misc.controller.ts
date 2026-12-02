import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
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
  TargetCompanyRecord,
  TargetCompanyTier,
} from '../models/misc.models';
import { MiscService } from '../services/misc.service';

@Controller('misc')
export class MiscController {
  constructor(private readonly miscService: MiscService) {}

  // ── Accomplishments / Story Corpus ──────────────────────────────────────────

  @Get('accomplishments')
  listAccomplishments(@Query('candidateProfileId') candidateProfileId?: string): Accomplishment[] {
    return this.miscService.listAccomplishments(candidateProfileId);
  }

  @Post('accomplishments')
  createAccomplishment(
    @Body()
    body: {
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
    },
  ): Accomplishment {
    return this.miscService.createAccomplishment(body);
  }

  @Patch('accomplishments/:id')
  updateAccomplishment(@Param('id') id: string, @Body() body: Partial<Accomplishment>): Accomplishment {
    return this.miscService.updateAccomplishment(id, body);
  }

  @Delete('accomplishments/:id')
  @HttpCode(204)
  deleteAccomplishment(@Param('id') id: string): void {
    this.miscService.deleteAccomplishment(id);
  }

  // ── Resume Tailor ───────────────────────────────────────────────────────────

  @Post('resume-tailor')
  tailorResume(
    @Body()
    body: {
      candidateProfileId?: string;
      jobTitle: string;
      descriptionText: string;
      resumeFileId?: string;
    },
  ): ResumeTailorResult {
    return this.miscService.tailorResumeForJob(body);
  }

  // ── Cover Letters ───────────────────────────────────────────────────────────

  @Get('cover-letters')
  listCoverLetters(@Query('candidateProfileId') candidateProfileId?: string): CoverLetterRecord[] {
    return this.miscService.listCoverLetters(candidateProfileId);
  }

  @Post('cover-letters/generate')
  generateCoverLetter(
    @Body()
    body: {
      candidateProfileId?: string;
      companyName: string;
      jobTitle: string;
      jobDescription?: string;
    },
  ): CoverLetterRecord {
    return this.miscService.generateCoverLetter(body);
  }

  @Patch('cover-letters/:id')
  updateCoverLetter(
    @Param('id') id: string,
    @Body() body: { content?: string; jobTitle?: string; companyName?: string },
  ): CoverLetterRecord {
    return this.miscService.updateCoverLetter(id, body);
  }

  @Delete('cover-letters/:id')
  @HttpCode(204)
  deleteCoverLetter(@Param('id') id: string): void {
    this.miscService.deleteCoverLetter(id);
  }

  // ── Referrals ───────────────────────────────────────────────────────────────

  @Get('referrals')
  listReferrals(@Query('candidateProfileId') candidateProfileId?: string): ReferralRecord[] {
    return this.miscService.listReferrals(candidateProfileId);
  }

  @Post('referrals')
  createReferral(
    @Body()
    body: {
      candidateProfileId?: string;
      contactName: string;
      contactEmail?: string | null;
      contactRole?: string | null;
      companyName: string;
      targetRole?: string;
      status?: ReferralStatus;
      notes?: string | null;
      linkedUrl?: string | null;
    },
  ): ReferralRecord {
    return this.miscService.createReferral(body);
  }

  @Patch('referrals/:id')
  updateReferral(@Param('id') id: string, @Body() body: Partial<ReferralRecord>): ReferralRecord {
    return this.miscService.updateReferral(id, body);
  }

  @Delete('referrals/:id')
  @HttpCode(204)
  deleteReferral(@Param('id') id: string): void {
    this.miscService.deleteReferral(id);
  }

  // ── Target Companies ────────────────────────────────────────────────────────

  @Get('target-companies')
  listTargetCompanies(@Query('candidateProfileId') candidateProfileId?: string): TargetCompanyRecord[] {
    return this.miscService.listTargetCompanies(candidateProfileId);
  }

  @Post('target-companies')
  createTargetCompany(
    @Body()
    body: {
      candidateProfileId?: string;
      companyName: string;
      tier?: TargetCompanyTier;
      maxApplications?: number;
      careersUrl?: string | null;
      notes?: string | null;
    },
  ): TargetCompanyRecord {
    return this.miscService.createTargetCompany(body);
  }

  @Patch('target-companies/:id')
  updateTargetCompany(
    @Param('id') id: string,
    @Body() body: Partial<TargetCompanyRecord>,
  ): TargetCompanyRecord {
    return this.miscService.updateTargetCompany(id, body);
  }

  @Delete('target-companies/:id')
  @HttpCode(204)
  deleteTargetCompany(@Param('id') id: string): void {
    this.miscService.deleteTargetCompany(id);
  }

  // ── Markets & Playbooks ─────────────────────────────────────────────────────

  @Get('markets')
  listMarkets(@Query('candidateProfileId') candidateProfileId?: string): MarketTargetRecord[] {
    return this.miscService.listMarkets(candidateProfileId);
  }

  @Post('markets')
  createMarket(
    @Body()
    body: {
      candidateProfileId?: string;
      name: string;
      regionType?: MarketRegionType;
      locations?: string[];
      maxPostingAgeDays?: number;
      visaNotes?: string | null;
      notes?: string | null;
    },
  ): MarketTargetRecord {
    return this.miscService.createMarket(body);
  }

  @Patch('markets/:id')
  updateMarket(@Param('id') id: string, @Body() body: Partial<MarketTargetRecord>): MarketTargetRecord {
    return this.miscService.updateMarket(id, body);
  }

  @Delete('markets/:id')
  @HttpCode(204)
  deleteMarket(@Param('id') id: string): void {
    this.miscService.deleteMarket(id);
  }

  // ── Interview Prep ──────────────────────────────────────────────────────────

  @Get('interview-prep')
  listPrepItems(@Query('candidateProfileId') candidateProfileId?: string): InterviewPrepItem[] {
    return this.miscService.listPrepItems(candidateProfileId);
  }

  @Post('interview-prep')
  createPrepItem(
    @Body()
    body: {
      candidateProfileId?: string;
      category?: string;
      topic: string;
      companyName?: string | null;
      status?: PrepStatus;
      notes?: string | null;
      linkedAccomplishmentIds?: string[];
    },
  ): InterviewPrepItem {
    return this.miscService.createPrepItem(body);
  }

  @Patch('interview-prep/:id')
  updatePrepItem(@Param('id') id: string, @Body() body: Partial<InterviewPrepItem>): InterviewPrepItem {
    return this.miscService.updatePrepItem(id, body);
  }

  @Delete('interview-prep/:id')
  @HttpCode(204)
  deletePrepItem(@Param('id') id: string): void {
    this.miscService.deletePrepItem(id);
  }

  // ── Diagnostics & Leases ────────────────────────────────────────────────────

  @Get('diagnostics')
  getDiagnostics(): SystemDiagnosticsSnapshot {
    return this.miscService.getDiagnostics();
  }

  @Delete('diagnostics/leases/:claimKey')
  releaseLease(@Param('claimKey') claimKey: string): { released: boolean } {
    return this.miscService.releaseLease(claimKey);
  }
}
