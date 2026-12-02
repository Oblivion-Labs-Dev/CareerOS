import { Module } from '@nestjs/common';
import { PersonaModule } from '../persona';
import { RecallController } from './controllers/recall.controller';
import { RecallRepository } from './repositories/recall.repository';
import { AnswerResolverService } from './services/answer-resolver.service';
import { RecallService } from './services/recall.service';

@Module({
  imports: [PersonaModule],
  controllers: [RecallController],
  providers: [RecallService, RecallRepository, AnswerResolverService],
  exports: [RecallService, AnswerResolverService],
})
export class RecallModule {}
