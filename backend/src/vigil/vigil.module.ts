import { Module } from '@nestjs/common';
import { VigilController } from './controllers/vigil.controller';
import { VigilRepository } from './repositories/vigil.repository';
import { VigilService } from './services/vigil.service';

@Module({
  controllers: [VigilController],
  providers: [VigilService, VigilRepository],
  exports: [VigilService],
})
export class VigilModule {}
