import { Module } from '@nestjs/common';
import { PersonaModule } from '../persona';
import { MiscController } from './controllers/misc.controller';
import { MiscRepository } from './repositories/misc.repository';
import { MiscService } from './services/misc.service';

@Module({
  imports: [PersonaModule],
  controllers: [MiscController],
  providers: [MiscRepository, MiscService],
  exports: [MiscService],
})
export class MiscModule {}
