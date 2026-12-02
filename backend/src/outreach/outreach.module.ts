import { Module } from '@nestjs/common';
import { CompassModule } from '../compass/compass.module';
import { PersonaModule } from '../persona';
import { ScoutModule } from '../scout';
import { OutreachController } from './controllers/outreach.controller';
import { OutreachRepository } from './repositories/outreach.repository';
import { CandidateContextService } from './services/candidate-context.service';
import { EmailPersonalizerService } from './services/email-personalizer.service';
import { GmailOutreachService } from './services/gmail-outreach.service';
import { OutreachService } from './services/outreach.service';
import { ProspectingService } from './services/prospecting.service';

@Module({
  imports: [PersonaModule, ScoutModule, CompassModule],
  controllers: [OutreachController],
  providers: [
    OutreachRepository,
    CandidateContextService,
    ProspectingService,
    EmailPersonalizerService,
    GmailOutreachService,
    OutreachService,
  ],
  exports: [OutreachService],
})
export class OutreachModule {}
