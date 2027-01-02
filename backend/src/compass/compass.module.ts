import { Module } from '@nestjs/common';
import { PersonaModule } from '../persona';
import { ScoutModule } from '../scout';
import { CompassController } from './controllers/compass.controller';
import { CompassService } from './services/compass.service';

@Module({
  imports: [PersonaModule, ScoutModule],
  controllers: [CompassController],
  providers: [CompassService],
  exports: [CompassService],
})
export class CompassModule {}
