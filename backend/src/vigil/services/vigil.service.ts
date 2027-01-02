import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { VigilQueueItemStatus } from '../enums/vigil.enums';
import { EnqueueJobInput } from '../interfaces/enqueue-job.interface';
import { UpdateVigilSettingsInput } from '../interfaces/update-vigil-settings.interface';
import { VigilQueueItem } from '../models/vigil-queue-item.model';
import { VigilSettings } from '../models/vigil-settings.model';
import { VigilRepository } from '../repositories/vigil.repository';
import { generateVigilQueueItemId } from '../utils/vigil-id.util';

@Injectable()
export class VigilService {
  private readonly logger = new Logger(VigilService.name);
  private lastEnqueueMs = 0;

  constructor(private readonly vigilRepository: VigilRepository) {}

  // ── Settings ─────────────────────────────────────────────────────────────

  getSettings(): VigilSettings {
    return this.vigilRepository.getSettings();
  }

  updateSettings(input: UpdateVigilSettingsInput): VigilSettings {
    const current = this.vigilRepository.getSettings();
    const updated: VigilSettings = {
      ...current,
      ...(input.enabled !== undefined && { enabled: input.enabled }),
      ...(input.maxPerNight !== undefined && { maxPerNight: input.maxPerNight }),
      ...(input.minFitScore !== undefined && { minFitScore: input.minFitScore }),
      ...(input.enabledRoles !== undefined && { enabledRoles: input.enabledRoles }),
      ...(input.nightStartHour !== undefined && { nightStartHour: input.nightStartHour }),
      ...(input.nightEndHour !== undefined && { nightEndHour: input.nightEndHour }),
      updatedAtUtc: new Date(),
    };
    this.vigilRepository.saveSettings(updated);
    this.logger.log(`Vigil settings updated — enabled: ${updated.enabled}, maxPerNight: ${updated.maxPerNight}`);
    return updated;
  }

  // ── Queue ─────────────────────────────────────────────────────────────────

  enqueueJob(input: EnqueueJobInput): VigilQueueItem {
    const existing = this.vigilRepository.findItemByJob(input.candidateProfileId, input.jobListingId);
    if (existing) {
      // Block if the item is still active
      if (
        existing.status === VigilQueueItemStatus.Pending ||
        existing.status === VigilQueueItemStatus.Applying
      ) {
        throw new ConflictException(
          `Job ${input.jobListingId} already in Vigil queue for profile ${input.candidateProfileId}`,
        );
      }
      // Completed item (Applied/Failed/Skipped) — remove it to allow retry
      this.vigilRepository.deleteItem(existing.vigilQueueItemId);
    }

    this.lastEnqueueMs = Math.max(Date.now(), this.lastEnqueueMs + 1);
    const item: VigilQueueItem = {
      vigilQueueItemId: generateVigilQueueItemId(),
      candidateProfileId: input.candidateProfileId,
      jobListingId: input.jobListingId,
      companyName: input.companyName,
      jobTitle: input.jobTitle,
      applyUrl: input.applyUrl,
      role: input.role ?? null,
      profileLabel: input.profileLabel ?? null,
      applyProfileId: input.applyProfileId ?? null,
      fitScore: input.fitScore ?? null,
      status: VigilQueueItemStatus.Pending,
      ledgerEntryId: null,
      pilotRunId: null,
      skipReason: null,
      enqueuedAtUtc: new Date(this.lastEnqueueMs),
      appliedAtUtc: null,
    };
    this.vigilRepository.saveItem(item);
    this.logger.log(`Enqueued: ${item.vigilQueueItemId} — ${input.companyName} / ${input.jobTitle}`);
    return item;
  }

  /**
   * Returns the next Pending item that passes settings filters (role, fitScore).
   * Returns null when queue is exhausted or all remaining items are filtered out.
   */
  dequeueNext(): VigilQueueItem | null {
    const settings = this.vigilRepository.getSettings();
    const pending = this.vigilRepository
      .findAllItems()
      .filter((i) => i.status === VigilQueueItemStatus.Pending)
      .filter((i) => {
        if (i.fitScore !== null && i.fitScore < settings.minFitScore) return false;
        if (i.role !== null && !settings.enabledRoles.includes(i.role)) return false;
        return true;
      })
      // Preserve enqueue order (round-robin company diversity from Autopilot.launch), tie-break by fitScore
      .sort((a, b) => {
        const timeDiff = a.enqueuedAtUtc.getTime() - b.enqueuedAtUtc.getTime();
        if (timeDiff !== 0) return timeDiff;
        return (b.fitScore ?? 0) - (a.fitScore ?? 0);
      });

    return pending[0] ?? null;
  }

  markApplying(vigilQueueItemId: string): VigilQueueItem {
    return this.transitionStatus(vigilQueueItemId, VigilQueueItemStatus.Applying);
  }

  markApplied(
    vigilQueueItemId: string,
    refs: { ledgerEntryId: string; pilotRunId: string },
  ): VigilQueueItem {
    const item = this.requireItem(vigilQueueItemId);
    const updated: VigilQueueItem = {
      ...item,
      status: VigilQueueItemStatus.Applied,
      ledgerEntryId: refs.ledgerEntryId,
      pilotRunId: refs.pilotRunId,
      appliedAtUtc: new Date(),
    };
    return this.vigilRepository.saveItem(updated);
  }

  markSkipped(vigilQueueItemId: string, reason: string): VigilQueueItem {
    const item = this.requireItem(vigilQueueItemId);
    const updated: VigilQueueItem = { ...item, status: VigilQueueItemStatus.Skipped, skipReason: reason };
    return this.vigilRepository.saveItem(updated);
  }

  markFailed(vigilQueueItemId: string, reason: string): VigilQueueItem {
    const item = this.requireItem(vigilQueueItemId);
    const updated: VigilQueueItem = { ...item, status: VigilQueueItemStatus.Failed, skipReason: reason };
    return this.vigilRepository.saveItem(updated);
  }

  listQueue(status?: VigilQueueItemStatus): VigilQueueItem[] {
    const all = this.vigilRepository.findAllItems();
    return status ? all.filter((i) => i.status === status) : all;
  }

  getQueueItem(vigilQueueItemId: string): VigilQueueItem {
    return this.requireItem(vigilQueueItemId);
  }

  removeQueueItem(vigilQueueItemId: string): void {
    const exists = this.vigilRepository.deleteItem(vigilQueueItemId);
    if (!exists) throw new NotFoundException(`VigilQueueItem ${vigilQueueItemId} not found`);
  }

  requeueItem(vigilQueueItemId: string): VigilQueueItem {
    const item = this.requireItem(vigilQueueItemId);
    const updated: VigilQueueItem = {
      ...item,
      status: VigilQueueItemStatus.Pending,
      skipReason: null,
      enqueuedAtUtc: new Date(),
    };
    this.vigilRepository.saveItem(updated);
    this.logger.log(`Requeued: ${vigilQueueItemId} — ${item.companyName} / ${item.jobTitle}`);
    return updated;
  }

  clearPendingQueue(): void {
    this.vigilRepository.clearAllPending();
    this.logger.log('Vigil pending queue cleared');
  }

  clearQueue(): void {
    this.vigilRepository.clearAll();
    this.logger.log('Vigil queue cleared');
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private requireItem(vigilQueueItemId: string): VigilQueueItem {
    const item = this.vigilRepository.findItemById(vigilQueueItemId);
    if (!item) throw new NotFoundException(`VigilQueueItem ${vigilQueueItemId} not found`);
    return item;
  }

  private transitionStatus(vigilQueueItemId: string, status: VigilQueueItemStatus): VigilQueueItem {
    const item = this.requireItem(vigilQueueItemId);
    return this.vigilRepository.saveItem({ ...item, status });
  }
}
