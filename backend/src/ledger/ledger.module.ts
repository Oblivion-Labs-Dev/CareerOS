import { Module } from '@nestjs/common';
import { LedgerController } from './controllers/ledger.controller';
import { LedgerRepository } from './repositories/ledger.repository';
import { EmailSyncService } from './services/email-sync.service';
import { LedgerService } from './services/ledger.service';

@Module({
  controllers: [LedgerController],
  providers: [LedgerService, LedgerRepository, EmailSyncService],
  exports: [LedgerService, EmailSyncService],
})
export class LedgerModule {}
