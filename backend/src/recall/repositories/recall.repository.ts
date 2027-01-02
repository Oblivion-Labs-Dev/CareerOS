import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { RecallAnswer } from '../models/recall-answer.model';
import { SEEDED_RECALL_ANSWERS } from '../utils/recall-seed.util';

const DATA_FILE = path.join(process.cwd(), 'data', 'recall.json');

@Injectable()
export class RecallRepository implements OnModuleInit {
  private readonly logger = new Logger(RecallRepository.name);
  private readonly answers = new Map<string, RecallAnswer>(
    SEEDED_RECALL_ANSWERS.map((a) => [a.recallAnswerId, { ...a }]),
  );

  onModuleInit() {
    this.loadFromDisk();
  }

  private loadFromDisk() {
    try {
      if (!fs.existsSync(DATA_FILE)) return;
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const persisted: RecallAnswer[] = JSON.parse(raw);
      for (const a of persisted) {
        // Persisted answers take precedence over seeds for the same ID
        this.answers.set(a.recallAnswerId, {
          ...a,
          createdAtUtc: new Date(a.createdAtUtc),
          lastUsedAtUtc: a.lastUsedAtUtc ? new Date(a.lastUsedAtUtc) : null,
        });
      }
      this.logger.log(`Loaded ${persisted.length} recall answers from disk`);
    } catch (err) {
      this.logger.warn(`Could not load recall.json: ${(err as Error).message}`);
    }
  }

  private saveToDisk() {
    try {
      const dir = path.dirname(DATA_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      // Only persist non-seed answers (ones added/edited at runtime)
      const seedIds = new Set(SEEDED_RECALL_ANSWERS.map((a) => a.recallAnswerId));
      const toSave = Array.from(this.answers.values()).filter((a) => !seedIds.has(a.recallAnswerId));
      fs.writeFileSync(DATA_FILE, JSON.stringify(toSave, null, 2), 'utf-8');
    } catch (err) {
      this.logger.warn(`Could not save recall.json: ${(err as Error).message}`);
    }
  }

  saveAnswer(answer: RecallAnswer): RecallAnswer {
    this.answers.set(answer.recallAnswerId, { ...answer });
    this.saveToDisk();
    return { ...answer };
  }

  findById(recallAnswerId: string): RecallAnswer | undefined {
    const a = this.answers.get(recallAnswerId);
    return a ? { ...a } : undefined;
  }

  findAll(): RecallAnswer[] {
    return Array.from(this.answers.values()).map((a) => ({ ...a }));
  }

  deleteById(recallAnswerId: string): boolean {
    const deleted = this.answers.delete(recallAnswerId);
    if (deleted) this.saveToDisk();
    return deleted;
  }
}
