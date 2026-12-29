import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { AddRecallAnswerInput } from '../interfaces/add-recall-answer.interface';
import { RecallAnswer } from '../models/recall-answer.model';
import { RECALL_ROUTES } from '../routes/recall.routes';
import { RecallService } from '../services/recall.service';

@Controller(RECALL_ROUTES.BASE)
export class RecallController {
  constructor(private readonly recallService: RecallService) {}

  @Post(RECALL_ROUTES.ANSWERS)
  addAnswer(@Body() body: AddRecallAnswerInput): RecallAnswer {
    return this.recallService.addAnswer(body);
  }

  @Get(RECALL_ROUTES.ANSWERS)
  listAnswers(): RecallAnswer[] {
    return this.recallService.listAnswers();
  }

  // Must be declared before ANSWER_BY_ID to avoid NestJS treating 'lookup' as a param
  @Get(RECALL_ROUTES.ANSWER_LOOKUP)
  lookup(
    @Query('label') label: string,
    @Query('company') company: string,
  ): RecallAnswer | null {
    return this.recallService.lookup(label, company);
  }

  @Get(RECALL_ROUTES.ANSWER_BY_ID)
  getAnswerById(@Param('recallAnswerId') recallAnswerId: string): RecallAnswer {
    return this.recallService.getAnswerById(recallAnswerId);
  }

  @Patch(RECALL_ROUTES.ANSWER_BY_ID)
  updateAnswer(
    @Param('recallAnswerId') recallAnswerId: string,
    @Body() body: Partial<{ questionLabel: string; answerText: string; companyName: string | null }>,
  ): RecallAnswer {
    return this.recallService.updateAnswer(recallAnswerId, body);
  }

  @Delete(RECALL_ROUTES.ANSWER_BY_ID)
  @HttpCode(204)
  deleteAnswer(@Param('recallAnswerId') recallAnswerId: string): void {
    this.recallService.deleteAnswer(recallAnswerId);
  }
}
