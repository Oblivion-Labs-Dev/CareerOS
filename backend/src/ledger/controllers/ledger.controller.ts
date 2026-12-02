import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { CreateEntryInput } from '../interfaces/create-entry.interface';
import { UpdateStageInput } from '../interfaces/update-stage.interface';
import { ApplicationTrackerEntry } from '../models/application-tracker-entry.model';
import { StageTransition } from '../models/stage-transition.model';
import { LEDGER_ROUTES } from '../routes/ledger.routes';
import { EmailSyncResult, EmailSyncService, EmailSyncStatus } from '../services/email-sync.service';
import { LedgerService } from '../services/ledger.service';

@Controller(LEDGER_ROUTES.BASE)
export class LedgerController {
  constructor(
    private readonly ledgerService: LedgerService,
    private readonly emailSyncService: EmailSyncService,
  ) {}

  @Get(LEDGER_ROUTES.EMAIL_SYNC_STATUS)
  getEmailSyncStatus(): EmailSyncStatus {
    return this.emailSyncService.getStatus();
  }

  @Post(LEDGER_ROUTES.EMAIL_SYNC_RUN)
  runEmailSync(
    @Body() body?: { candidateProfileId?: string; lookbackDays?: number; reconcileUnconfirmed?: boolean },
  ): Promise<EmailSyncResult> {
    return this.emailSyncService.syncInbox(body);
  }

  @Post(LEDGER_ROUTES.ENTRIES)
  createEntry(@Body() body: CreateEntryInput): ApplicationTrackerEntry {
    return this.ledgerService.createEntry(body);
  }

  // Must be declared before ENTRY_BY_ID so 'clear' is not treated as a param
  @Delete(LEDGER_ROUTES.ENTRIES_CLEAR)
  @HttpCode(HttpStatus.NO_CONTENT)
  clearAll(): void {
    this.ledgerService.clearAll();
  }

  @Get(LEDGER_ROUTES.ENTRIES)
  listEntries(@Query('candidateProfileId') candidateProfileId?: string): ApplicationTrackerEntry[] {
    return this.ledgerService.listEntries(candidateProfileId);
  }

  // Must be declared before ENTRY_BY_ID so 'check' is not treated as a param
  @Get(LEDGER_ROUTES.ENTRY_CHECK)
  check(
    @Query('candidateProfileId') candidateProfileId: string,
    @Query('jobListingId') jobListingId: string,
  ): { applied: boolean } {
    return { applied: this.ledgerService.hasApplied(candidateProfileId, jobListingId) };
  }

  @Get(LEDGER_ROUTES.ENTRY_BY_ID)
  getEntry(@Param('applicationTrackerEntryId') id: string): ApplicationTrackerEntry {
    return this.ledgerService.getEntryById(id);
  }

  @Patch(LEDGER_ROUTES.ENTRY_STAGE)
  updateStage(
    @Param('applicationTrackerEntryId') id: string,
    @Body() body: UpdateStageInput,
  ): ApplicationTrackerEntry {
    return this.ledgerService.updateStage(id, body);
  }

  @Delete(LEDGER_ROUTES.ENTRY_BY_ID)
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteEntry(@Param('applicationTrackerEntryId') id: string): void {
    this.ledgerService.deleteEntry(id);
  }

  @Get(LEDGER_ROUTES.ENTRY_TRANSITIONS)
  getTransitions(@Param('applicationTrackerEntryId') id: string): StageTransition[] {
    return this.ledgerService.getTransitions(id);
  }

  @Get(LEDGER_ROUTES.ENTRY_RECEIPT)
  getReceipt(@Param('applicationTrackerEntryId') id: string) {
    return this.ledgerService.getReceipt(id);
  }
}
