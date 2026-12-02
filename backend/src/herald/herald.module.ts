import { Module } from '@nestjs/common';
import { ConsoleChannel } from './channels/console.channel';
import { HeraldController } from './controllers/herald.controller';
import { HeraldRepository } from './repositories/herald.repository';
import { HeraldService } from './services/herald.service';

@Module({
  controllers: [HeraldController],
  providers: [HeraldService, HeraldRepository, ConsoleChannel],
  exports: [HeraldService],
})
export class HeraldModule {}
