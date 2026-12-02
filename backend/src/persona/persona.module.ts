import { Module } from '@nestjs/common';
import { PersonaController } from './controllers/persona.controller';
import { PersonaService } from './services/persona.service';
import { PersonaRepository } from './repositories/persona.repository';
import { ResumeParserService } from './services/resume-parser.service';

@Module({
  controllers: [PersonaController],
  providers: [PersonaService, PersonaRepository, ResumeParserService],
  exports: [PersonaService, ResumeParserService],
})
export class PersonaModule {}
