import { Module } from '@nestjs/common';
import { ScoutController } from './controllers/scout.controller';
import { ScoutService } from './services/scout.service';
import { ScoutRepository } from './repositories/scout.repository';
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
import { RipplingConnector } from './connectors/rippling/rippling.connector';
import { BambooHRConnector } from './connectors/bamboohr/bamboohr.connector';
import { GemConnector } from './connectors/gem/gem.connector';
import { TeamtailorConnector } from './connectors/teamtailor/teamtailor.connector';
import { PersonioConnector } from './connectors/personio/personio.connector';
import { SimplifyJobsConnector } from './connectors/simplifyjobs/simplifyjobs.connector';
import { OracleHcmConnector } from './connectors/oraclehcm/oraclehcm.connector';
import { EightfoldConnector } from './connectors/eightfold/eightfold.connector';

@Module({
  controllers: [ScoutController],
  providers: [
    ScoutService,
    ScoutRepository,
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
    RipplingConnector,
    BambooHRConnector,
    GemConnector,
    TeamtailorConnector,
    PersonioConnector,
    SimplifyJobsConnector,
    OracleHcmConnector,
    EightfoldConnector,
  ],
  exports: [ScoutService],
})
export class ScoutModule {}
