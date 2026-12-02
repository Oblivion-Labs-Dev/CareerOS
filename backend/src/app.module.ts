import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { DatabaseModule } from './database';
import { SettingsModule } from './settings';
import { PersonaModule } from './persona';
import { RecallModule } from './recall/recall.module';
import { ScoutModule } from './scout';
import { CompassModule } from './compass/compass.module';
import { PilotModule } from './pilot';
import { LedgerModule } from './ledger';
import { HeraldModule } from './herald';
import { ConduitModule } from './conduit';
import { VigilModule } from './vigil/vigil.module';
import { OracleModule } from './oracle/oracle.module';
import { DeferredModule } from './deferred/deferred.module';
import { OutreachModule } from './outreach';
import { MiscModule } from './misc';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    EventEmitterModule.forRoot(),
    DatabaseModule,
    SettingsModule,
    PersonaModule,
    RecallModule,
    ScoutModule,
    CompassModule,
    PilotModule,
    LedgerModule,
    HeraldModule,
    ConduitModule,
    VigilModule,
    OracleModule,
    DeferredModule,
    OutreachModule,
    MiscModule,
  ],
})
export class AppModule {}
