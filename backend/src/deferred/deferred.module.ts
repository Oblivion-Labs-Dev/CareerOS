import { Module } from '@nestjs/common';
import { DeferredJobController } from './controllers/deferred-job.controller';
import { DeferredJobRepository } from './repositories/deferred-job.repository';
import { DeferredJobService } from './services/deferred-job.service';

@Module({
  controllers: [DeferredJobController],
  providers: [DeferredJobService, DeferredJobRepository],
  exports: [DeferredJobService],
})
export class DeferredModule {}
