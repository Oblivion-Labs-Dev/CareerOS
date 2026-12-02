import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { RecallAnswerScope } from '../enums/recall.enums';
import { AnswerProvenance, RecallAnswer } from '../models/recall-answer.model';
import { normalizeLabel } from '../utils/label-normalize.util';

interface RecallRow {
  recall_answer_id: string;
  candidate_profile_id: string;
  question_label: string;
  normalized_label: string;
  answer_text: string;
  scope: string;
  company_name: string | null;
  provenance: string;
  use_count: number;
  created_at: string;
  last_used_at: string | null;
}

function mapRow(row: RecallRow): RecallAnswer {
  return {
    recallAnswerId: row.recall_answer_id,
    candidateProfileId: row.candidate_profile_id,
    questionLabel: row.question_label,
    answerText: row.answer_text,
    scope: row.scope as RecallAnswerScope,
    companyName: row.company_name,
    provenance: (row.provenance || 'USER_SAVED') as AnswerProvenance,
    useCount: row.use_count,
    createdAtUtc: new Date(row.created_at),
    lastUsedAtUtc: row.last_used_at ? new Date(row.last_used_at) : null,
  };
}

@Injectable()
export class RecallRepository {
  constructor(private readonly dbService: DatabaseService) {}

  saveAnswer(answer: RecallAnswer): RecallAnswer {
    this.dbService.db
      .prepare(
        `INSERT INTO recall_answers (
           recall_answer_id, candidate_profile_id, question_label, normalized_label,
           answer_text, scope, company_name, provenance, use_count, created_at, last_used_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(recall_answer_id) DO UPDATE SET
           question_label = excluded.question_label,
           normalized_label = excluded.normalized_label,
           answer_text = excluded.answer_text,
           scope = excluded.scope,
           company_name = excluded.company_name,
           provenance = excluded.provenance,
           use_count = excluded.use_count,
           last_used_at = excluded.last_used_at`,
      )
      .run(
        answer.recallAnswerId,
        answer.candidateProfileId ?? '',
        answer.questionLabel,
        normalizeLabel(answer.questionLabel),
        answer.answerText,
        answer.scope,
        answer.companyName,
        answer.provenance ?? 'USER_SAVED',
        answer.useCount,
        answer.createdAtUtc.toISOString(),
        answer.lastUsedAtUtc ? answer.lastUsedAtUtc.toISOString() : null,
      );
    return { ...answer };
  }

  incrementUse(recallAnswerId: string): void {
    this.dbService.db
      .prepare(
        `UPDATE recall_answers
         SET use_count = use_count + 1, last_used_at = ?
         WHERE recall_answer_id = ?`,
      )
      .run(new Date().toISOString(), recallAnswerId);
  }

  findById(recallAnswerId: string): RecallAnswer | undefined {
    const row = this.dbService.db
      .prepare('SELECT * FROM recall_answers WHERE recall_answer_id = ?')
      .get(recallAnswerId) as unknown as RecallRow | undefined;
    return row ? mapRow(row) : undefined;
  }

  findAll(): RecallAnswer[] {
    const rows = this.dbService.db
      .prepare('SELECT * FROM recall_answers ORDER BY use_count DESC, created_at DESC')
      .all() as unknown as RecallRow[];
    return rows.map(mapRow);
  }

  deleteById(recallAnswerId: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM recall_answers WHERE recall_answer_id = ?')
      .run(recallAnswerId);
    return Number(res.changes) > 0;
  }
}
