import { Module } from '@nestjs/common';
import { ScoutController } from './controllers/scout.controller';
import { ScoutService } from './services/scout.service';
import { ScoutRepository } from './repositories/scout.repository';
import { LevelsFyiService } from './services/levels-fyi.service';
import { GreenhouseConnector } from './connectors/greenhouse/greenhouse.connector';
import { LeverConnector } from './connectors/lever/lever.connector';
import { AshbyConnector } from './connectors/ashby/ashby.connector';
import { SmartRecruitersConnector } from './connectors/smartrecruiters/smartrecruiters.connector';
import { WorkableConnector } from './connectors/workable/workable.connector';
import { RecruiteeConnector } from './connectors/recruitee/recruitee.connector';
import { PinpointConnector } from './connectors/pinpoint/pinpoint.connector';
import { BreezyConnector } from './connectors/breezy/breezy.connector';
import { WorkdayConnector } from './connectors/workday/workday.connector';
import { IcimsConnector } from './connectors/icims/icims.connector';
import { JobviteConnector } from './connectors/jobvite/jobvite.connector';
import { JazzHRConnector } from './connectors/jazzhr/jazzhr.connector';
import { IndeedConnector } from './connectors/indeed/indeed.connector';

@Module({
  controllers: [ScoutController],
  providers: [
    ScoutService,
    ScoutRepository,
    LevelsFyiService,
    GreenhouseConnector,
    LeverConnector,
    AshbyConnector,
    SmartRecruitersConnector,
    WorkableConnector,
    RecruiteeConnector,
    PinpointConnector,
    BreezyConnector,
    WorkdayConnector,
    IcimsConnector,
    JobviteConnector,
    JazzHRConnector,
    IndeedConnector,
  ],
  exports: [ScoutService, LevelsFyiService],
})
export class ScoutModule {}
