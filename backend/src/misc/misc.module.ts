import { Module } from '@nestjs/common';
import { OracleModule } from '../oracle/oracle.module';
import { PersonaModule } from '../persona';
import { MiscController } from './controllers/misc.controller';
import { MiscRepository } from './repositories/misc.repository';
import { MiscService } from './services/misc.service';

@Module({
  imports: [PersonaModule, OracleModule],
  controllers: [MiscController],
  providers: [MiscRepository, MiscService],
  exports: [MiscService],
})
export class MiscModule {}
