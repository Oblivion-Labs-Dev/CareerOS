import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { VigilQueueItemStatus } from '../enums/vigil.enums';
import { EnqueueJobInput } from '../interfaces/enqueue-job.interface';
import { UpdateVigilSettingsInput } from '../interfaces/update-vigil-settings.interface';
import { VigilQueueItem } from '../models/vigil-queue-item.model';
import { VigilSettings } from '../models/vigil-settings.model';
import { VIGIL_ROUTES } from '../routes/vigil.routes';
import { VigilService } from '../services/vigil.service';

@Controller(VIGIL_ROUTES.BASE)
export class VigilController {
  constructor(private readonly vigilService: VigilService) {}

  // ── Settings ──────────────────────────────────────────────────────────────

  @Get(VIGIL_ROUTES.SETTINGS)
  getSettings(): VigilSettings {
    return this.vigilService.getSettings();
  }

  @Patch(VIGIL_ROUTES.SETTINGS)
  updateSettings(@Body() body: UpdateVigilSettingsInput): VigilSettings {
    return this.vigilService.updateSettings(body);
  }

  // ── Queue ─────────────────────────────────────────────────────────────────

  // POST /vigil/queue/enqueue must be before GET /vigil/queue/:vigilQueueItemId
  @Post(VIGIL_ROUTES.ENQUEUE)
  enqueueJob(@Body() body: EnqueueJobInput): VigilQueueItem {
    return this.vigilService.enqueueJob(body);
  }

  // POST /vigil/queue/clear must be before GET /vigil/queue/:vigilQueueItemId
  @Post(VIGIL_ROUTES.QUEUE_CLEAR)
  clearQueue(): { cleared: true } {
    this.vigilService.clearQueue();
    return { cleared: true };
  }

  @Get(VIGIL_ROUTES.QUEUE)
  listQueue(@Query('status') status?: VigilQueueItemStatus): VigilQueueItem[] {
    return this.vigilService.listQueue(status);
  }

  @Get(VIGIL_ROUTES.QUEUE_ITEM)
  getQueueItem(@Param('vigilQueueItemId') vigilQueueItemId: string): VigilQueueItem {
    return this.vigilService.getQueueItem(vigilQueueItemId);
  }

  @Delete(VIGIL_ROUTES.QUEUE_ITEM)
  removeQueueItem(@Param('vigilQueueItemId') vigilQueueItemId: string): { removed: true } {
    this.vigilService.removeQueueItem(vigilQueueItemId);
    return { removed: true };
  }

  // Must come after QUEUE_ITEM DELETE so the route resolver sees it
  @Post(VIGIL_ROUTES.QUEUE_ITEM_REQUEUE)
  requeueItem(@Param('vigilQueueItemId') vigilQueueItemId: string): VigilQueueItem {
    return this.vigilService.requeueItem(vigilQueueItemId);
  }
}
