import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { StartDryRunInput } from '../interfaces/start-dry-run.interface';
import { StartLiveRunInput } from '../interfaces/start-live-run.interface';
import { StartAutopilotInput } from '../interfaces/start-autopilot.interface';
import { PilotRun } from '../models/pilot-run.model';
import { AutopilotStatus, DailyCampaignStatus } from '../models/autopilot-status.model';
import { PILOT_ROUTES } from '../routes/pilot.routes';
import { PilotService } from '../services/pilot.service';
import { AutopilotService, UpdateDailyCampaignInput } from '../services/autopilot.service';

@Controller(PILOT_ROUTES.BASE)
export class PilotController {
  constructor(
    private readonly pilotService: PilotService,
    private readonly autopilotService: AutopilotService,
  ) {}

  // ── Autopilot endpoints must come before /runs/* to avoid route conflicts ──

  @Get(PILOT_ROUTES.AUTOPILOT_STATUS)
  getAutopilotStatus(): AutopilotStatus {
    return this.autopilotService.getStatus();
  }

  @Post(PILOT_ROUTES.AUTOPILOT_LAUNCH)
  launchAutopilot(@Body() body: StartAutopilotInput): AutopilotStatus {
    return this.autopilotService.launch(body);
  }

  @Post(PILOT_ROUTES.AUTOPILOT_START)
  startAutopilot(@Body() body: StartAutopilotInput): AutopilotStatus {
    return this.autopilotService.start(body);
  }

  @Post(PILOT_ROUTES.AUTOPILOT_PAUSE)
  pauseAutopilot(): AutopilotStatus {
    return this.autopilotService.pause();
  }

  @Post(PILOT_ROUTES.AUTOPILOT_RESUME)
  resumeAutopilot(@Body() body: StartAutopilotInput): AutopilotStatus {
    return this.autopilotService.resume(body);
  }

  @Post(PILOT_ROUTES.AUTOPILOT_STOP)
  stopAutopilot(): AutopilotStatus {
    return this.autopilotService.stop();
  }

  @Get(PILOT_ROUTES.AUTOPILOT_DAILY_CAMPAIGN)
  getDailyCampaign(): DailyCampaignStatus {
    return this.autopilotService.getDailyCampaign();
  }

  @Patch(PILOT_ROUTES.AUTOPILOT_DAILY_CAMPAIGN)
  updateDailyCampaign(@Body() body: UpdateDailyCampaignInput): DailyCampaignStatus {
    return this.autopilotService.updateDailyCampaign(body);
  }

  // ── Manual run endpoints ───────────────────────────────────────────────────

  // POST /pilot/runs/dry-run and /pilot/runs/live-run must be declared before
  // GET /pilot/runs/:pilotRunId so the literal segments aren't swallowed as params
  @Post(PILOT_ROUTES.START_DRY_RUN)
  async startDryRun(@Body() body: StartDryRunInput): Promise<PilotRun> {
    return this.pilotService.startDryRun(body);
  }

  @Post(PILOT_ROUTES.START_LIVE_RUN)
  async startLiveRun(@Body() body: StartLiveRunInput): Promise<PilotRun> {
    return this.pilotService.startLiveRun(body);
  }

  @Post(PILOT_ROUTES.OPEN_FOR_USER)
  async openForUser(
    @Body()
    body: {
      candidateProfileId: string;
      jobListingId?: string;
      applyUrl?: string;
      applyProfileId?: string | null;
      profileLabel?: 'SDE' | 'AI' | 'NewGrad' | 'General' | null;
      companyName?: string;
      jobTitle?: string;
    },
  ): Promise<{ opened: boolean; url: string; profileLabel: string }> {
    return this.pilotService.openForUser(body);
  }

  @Get(PILOT_ROUTES.RUNS)
  listRuns(): PilotRun[] {
    return this.pilotService.listRuns();
  }

  @Get(PILOT_ROUTES.RUN_BY_ID)
  getRunById(@Param('pilotRunId') pilotRunId: string): PilotRun {
    return this.pilotService.getRunById(pilotRunId);
  }
}
