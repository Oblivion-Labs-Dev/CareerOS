import { Injectable } from '@nestjs/common';
import { VigilQueueItem } from '../models/vigil-queue-item.model';
import { VigilSettings } from '../models/vigil-settings.model';
import { AutoApplyRole } from '../enums/vigil.enums';

const DEFAULT_SETTINGS: VigilSettings = {
  enabled: false,
  maxPerNight: 0,
  minFitScore: 50,
  enabledRoles: [
    AutoApplyRole.SoftwareEngineer,
    AutoApplyRole.DevOps,
  ],
  nightStartHour: 22,
  nightEndHour: 6,
  updatedAtUtc: new Date(),
};

@Injectable()
export class VigilRepository {
  private settings: VigilSettings = { ...DEFAULT_SETTINGS };
  private readonly queue = new Map<string, VigilQueueItem>();

  // ── Settings ─────────────────────────────────────────────────────────────

  getSettings(): VigilSettings {
    return { ...this.settings };
  }

  saveSettings(settings: VigilSettings): VigilSettings {
    this.settings = { ...settings };
    return { ...this.settings };
  }

  // ── Queue ─────────────────────────────────────────────────────────────────

  saveItem(item: VigilQueueItem): VigilQueueItem {
    this.queue.set(item.vigilQueueItemId, { ...item });
    return { ...item };
  }

  findItemById(vigilQueueItemId: string): VigilQueueItem | undefined {
    const item = this.queue.get(vigilQueueItemId);
    return item ? { ...item } : undefined;
  }

  findItemByJob(candidateProfileId: string, jobListingId: string): VigilQueueItem | undefined {
    return Array.from(this.queue.values()).find(
      (i) => i.candidateProfileId === candidateProfileId && i.jobListingId === jobListingId,
    );
  }

  findAllItems(): VigilQueueItem[] {
    return Array.from(this.queue.values()).map((i) => ({ ...i }));
  }

  deleteItem(vigilQueueItemId: string): boolean {
    return this.queue.delete(vigilQueueItemId);
  }

  clearAllPending(): void {
    for (const [id, item] of this.queue.entries()) {
      if (item.status === 'PENDING') this.queue.delete(id);
    }
  }

  clearAll(): void {
    this.queue.clear();
  }
}
