import { Controller, Get, Param, Query } from '@nestjs/common';
import { CompassMatch, CompassMatchesResult } from '../models/compass-match.model';
import { COMPASS_ROUTES } from '../routes/compass.routes';
import { CompassService } from '../services/compass.service';

@Controller(COMPASS_ROUTES.BASE)
export class CompassController {
  constructor(private readonly compassService: CompassService) {}

  @Get(COMPASS_ROUTES.MATCHES)
  getMatches(
    @Query('candidateProfileId') candidateProfileId: string,
    @Query('boardSlug') boardSlug?: string,
  ): CompassMatchesResult {
    return this.compassService.scoreAllJobs(candidateProfileId, boardSlug);
  }

  @Get(COMPASS_ROUTES.SCORE_ONE)
  scoreOne(
    @Query('candidateProfileId') candidateProfileId: string,
    @Query('jobListingId') jobListingId: string,
  ): CompassMatch | null {
    return this.compassService.scoreOneJob(candidateProfileId, jobListingId);
  }
}
