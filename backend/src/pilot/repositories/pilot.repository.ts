import { Injectable } from '@nestjs/common';
import { PilotRun } from '../models/pilot-run.model';

const MAX_RUNS = 100;

@Injectable()
export class PilotRepository {
  private readonly runs = new Map<string, PilotRun>();

  saveRun(run: PilotRun): PilotRun {
    this.runs.set(run.pilotRunId, { ...run });
    if (this.runs.size > MAX_RUNS) {
      const oldest = this.runs.keys().next().value;
      if (oldest) this.runs.delete(oldest);
    }
    return { ...run };
  }

  findRunById(pilotRunId: string): PilotRun | undefined {
    const run = this.runs.get(pilotRunId);
    return run ? { ...run } : undefined;
  }

  findAllRuns(): PilotRun[] {
    return Array.from(this.runs.values()).map((r) => ({ ...r }));
  }
}
