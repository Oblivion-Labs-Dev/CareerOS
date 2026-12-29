import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import { OUTREACH_ROUTES } from '../routes/outreach.routes';
import { OutreachService, RunDailyBatchOptions, UpdateOutreachSettingsInput } from '../services/outreach.service';
import { ManualProspectInput } from '../services/prospecting.service';

@Controller(OUTREACH_ROUTES.BASE)
export class OutreachController {
  constructor(private readonly outreachService: OutreachService) {}

  @Get(OUTREACH_ROUTES.STATUS)
  getStatus() {
    return this.outreachService.getStatus();
  }

  @Get(OUTREACH_ROUTES.SETTINGS)
  getSettings() {
    return this.outreachService.getSettings();
  }

  @Patch(OUTREACH_ROUTES.SETTINGS)
  updateSettings(@Body() body: UpdateOutreachSettingsInput) {
    return this.outreachService.updateSettings(body);
  }

  @Get(OUTREACH_ROUTES.PROSPECTS)
  listProspects() {
    return this.outreachService.listProspects();
  }

  @Post(OUTREACH_ROUTES.PROSPECTS_DISCOVER)
  @HttpCode(HttpStatus.OK)
  discoverProspects() {
    return this.outreachService.discoverProspects();
  }

  @Post(OUTREACH_ROUTES.PROSPECTS_IMPORT)
  @HttpCode(HttpStatus.OK)
  importProspects(@Body() body: { csv?: string; prospects?: ManualProspectInput[] }) {
    return this.outreachService.importProspects(body);
  }

  @Get(OUTREACH_ROUTES.DRAFTS)
  listDrafts() {
    return this.outreachService.listDrafts();
  }

  @Post(OUTREACH_ROUTES.RUN)
  @HttpCode(HttpStatus.OK)
  runDailyBatch(@Body() body?: RunDailyBatchOptions) {
    return this.outreachService.runDailyBatch(body ?? {});
  }

  @Post(OUTREACH_ROUTES.DRAFT_PROMOTE)
  @HttpCode(HttpStatus.OK)
  promoteDraft(@Param('draftId') draftId: string) {
    return this.outreachService.promoteDraftToLive(draftId);
  }
}
