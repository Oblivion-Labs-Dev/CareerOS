import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { PILOT_ROUTES } from '../routes/pilot.routes';
import { AnswerGroupInput, QuestionsService } from '../services/questions.service';
import { QuestionGroup } from '../utils/question-groups.util';

@Controller(PILOT_ROUTES.BASE)
export class QuestionsController {
  constructor(private readonly questionsService: QuestionsService) {}

  // Review jobs grouped by shared screening question — answer once, unblock many.
  @Get(PILOT_ROUTES.PENDING_QUESTIONS)
  getPending(@Query('candidateProfileId') candidateProfileId: string): QuestionGroup[] {
    return this.questionsService.getPendingQuestionGroups(candidateProfileId);
  }

  @Post(PILOT_ROUTES.ANSWER_GROUP)
  answer(@Body() body: AnswerGroupInput): { saved: boolean; requeued: number } {
    return this.questionsService.answerQuestionGroup(body);
  }
}
