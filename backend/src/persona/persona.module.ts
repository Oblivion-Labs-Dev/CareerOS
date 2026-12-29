import { Module } from '@nestjs/common';
import { PersonaController } from './controllers/persona.controller';
import { PersonaService } from './services/persona.service';
import { PersonaRepository } from './repositories/persona.repository';

@Module({
  controllers: [PersonaController],
  providers: [PersonaService, PersonaRepository],
  exports: [PersonaService],
})
export class PersonaModule {}
