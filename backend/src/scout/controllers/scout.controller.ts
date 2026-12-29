import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ScoutService } from '../services/scout.service';
import { SCOUT_ROUTES } from '../routes/scout.routes';
import { AddJobBoardInput } from '../interfaces/add-job-board.interface';

@Controller(SCOUT_ROUTES.BASE)
export class ScoutController {
  constructor(private readonly scoutService: ScoutService) {}

  @Post(SCOUT_ROUTES.BOARDS)
  @HttpCode(HttpStatus.CREATED)
  addBoard(@Body() input: AddJobBoardInput) {
    return this.scoutService.addBoard(input);
  }

  @Get(SCOUT_ROUTES.BOARDS)
  listBoards() {
    return this.scoutService.listBoards();
  }

  @Post(SCOUT_ROUTES.BOARDS_REFRESH_ALL)
  @HttpCode(HttpStatus.OK)
  refreshAllBoards() {
    return this.scoutService.refreshAllBoards();
  }

  @Post(SCOUT_ROUTES.BOARD_REFRESH)
  @HttpCode(HttpStatus.OK)
  refreshBoard(@Param('jobBoardId') jobBoardId: string) {
    return this.scoutService.refreshBoard(jobBoardId);
  }

  @Delete(SCOUT_ROUTES.JOBS_CLEAR)
  @HttpCode(HttpStatus.NO_CONTENT)
  clearAllListings() {
    this.scoutService.clearAllListings();
  }

  // Declared after JOBS_CLEAR so 'clear' is not treated as a :jobListingId param
  @Delete(SCOUT_ROUTES.JOB_BY_ID)
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteJob(@Param('jobListingId') jobListingId: string) {
    this.scoutService.deleteListing(jobListingId);
  }

  @Get(SCOUT_ROUTES.JOBS)
  listOpenJobs(@Query('boardSlug') boardSlug?: string) {
    return this.scoutService.listOpenJobs(boardSlug);
  }

  @Get(SCOUT_ROUTES.JOB_BY_ID)
  getJobById(@Param('jobListingId') jobListingId: string) {
    return this.scoutService.getJobById(jobListingId);
  }
}
