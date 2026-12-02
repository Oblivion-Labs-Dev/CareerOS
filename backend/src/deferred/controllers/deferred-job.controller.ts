import { Controller, Delete, Get, HttpCode, HttpStatus, NotFoundException, Param } from '@nestjs/common';
import { DeferredJob } from '../models/deferred-job.model';
import { DEFERRED_ROUTES } from '../routes/deferred-job.routes';
import { DeferredJobService } from '../services/deferred-job.service';

@Controller(DEFERRED_ROUTES.BASE)
export class DeferredJobController {
  constructor(private readonly service: DeferredJobService) {}

  @Get(DEFERRED_ROUTES.LIST)
  listAll(): DeferredJob[] {
    return this.service.listAll();
  }

  @Delete(DEFERRED_ROUTES.CLEAR)
  clearAll(): { cleared: number } {
    const count = this.service.listAll().length;
    this.service.clearAll();
    return { cleared: count };
  }

  @Delete(DEFERRED_ROUTES.ITEM)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('deferredJobId') deferredJobId: string): void {
    const removed = this.service.remove(deferredJobId);
    if (!removed) throw new NotFoundException(`DeferredJob ${deferredJobId} not found`);
  }
}
