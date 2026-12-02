import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { ScoutModule } from '../src/scout';
import { ScoutService } from '../src/scout/services/scout.service';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const scoutService = app.select(ScoutModule).get(ScoutService);

  const boards = scoutService.listBoards();
  const line = '─'.repeat(60);

  console.log(`\n${line}`);
  console.log('  LUNOVA — SCOUT BOARDS');
  console.log(line);

  for (const [i, board] of boards.entries()) {
    const refreshed = board.lastRefreshedAtUtc ? board.lastRefreshedAtUtc.toISOString() : 'Never';
    console.log(`\n  [${i + 1}] ${board.companyName ?? board.boardSlug} (${board.sourceSystem})`);
    console.log(`      Slug:          ${board.boardSlug}`);
    console.log(`      ID:            ${board.jobBoardId}`);
    console.log(`      Active:        ${board.isActive ? 'Yes' : 'No'}`);
    console.log(`      Last Refresh:  ${refreshed}`);
  }

  console.log(`\n${line}`);
  console.log(`  ${boards.length} board(s) registered. Use POST /scout/boards/:jobBoardId/refresh to fetch jobs.`);
  console.log(`${'─'.repeat(60)}\n`);

  await app.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
