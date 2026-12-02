import { Module } from '@nestjs/common';
import { CompassModule } from '../compass';
import { DeferredModule } from '../deferred/deferred.module';
import { HeraldModule } from '../herald/herald.module';
import { LedgerModule } from '../ledger/ledger.module';
import { OracleModule } from '../oracle/oracle.module';
import { PersonaModule } from '../persona';
import { RecallModule } from '../recall';
import { ScoutModule } from '../scout';
import { VigilModule } from '../vigil/vigil.module';
import { PilotController } from './controllers/pilot.controller';
import { QuestionsController } from './controllers/questions.controller';
import { PilotRepository } from './repositories/pilot.repository';
import { AutopilotService } from './services/autopilot.service';
import { GreenhouseVerificationService } from './services/greenhouse-verification.service';
import { PilotService } from './services/pilot.service';
import { QuestionsService } from './services/questions.service';

@Module({
  imports: [PersonaModule, ScoutModule, RecallModule, LedgerModule, HeraldModule, VigilModule, CompassModule, OracleModule, DeferredModule],
  controllers: [PilotController, QuestionsController],
  providers: [PilotService, PilotRepository, AutopilotService, GreenhouseVerificationService, QuestionsService],
  exports: [PilotService, AutopilotService],
})
export class PilotModule {}
