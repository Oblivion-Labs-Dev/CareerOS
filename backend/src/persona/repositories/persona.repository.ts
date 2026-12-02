import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { CandidateProfile } from '../models/candidate-profile.model';
import { WorkExperienceEntry } from '../models/work-experience-entry.model';
import { EducationEntry } from '../models/education-entry.model';
import { SkillEntry } from '../models/skill-entry.model';
import { ProjectEntry } from '../models/project-entry.model';
import { CertificationEntry } from '../models/certification-entry.model';
import { ResumeFile } from '../models/resume-file.model';

function reviveProfile(raw: string): CandidateProfile {
  const parsed = JSON.parse(raw) as CandidateProfile;
  return {
    ...parsed,
    createdAtUtc: new Date(parsed.createdAtUtc),
    lastUpdatedAtUtc: new Date(parsed.lastUpdatedAtUtc),
  };
}

function reviveCreatedAt<T extends { createdAtUtc: Date }>(raw: string): T {
  const parsed = JSON.parse(raw) as T;
  return { ...parsed, createdAtUtc: new Date(parsed.createdAtUtc) };
}

@Injectable()
export class PersonaRepository {
  constructor(private readonly dbService: DatabaseService) {}

  findAllProfiles(): CandidateProfile[] {
    const rows = this.dbService.db
      .prepare('SELECT payload_json FROM profiles ORDER BY created_at ASC')
      .all() as Array<{ payload_json: string }>;
    return rows.map((r) => reviveProfile(r.payload_json));
  }

  findProfileById(candidateProfileId: string): CandidateProfile | null {
    const row = this.dbService.db
      .prepare('SELECT payload_json FROM profiles WHERE candidate_profile_id = ?')
      .get(candidateProfileId) as { payload_json: string } | undefined;
    return row ? reviveProfile(row.payload_json) : null;
  }

  saveProfile(profile: CandidateProfile): CandidateProfile {
    const now = profile.createdAtUtc.toISOString();
    const updated = profile.lastUpdatedAtUtc.toISOString();
    this.dbService.db
      .prepare(
        `INSERT INTO profiles (candidate_profile_id, payload_json, created_at, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(candidate_profile_id) DO UPDATE SET
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at`,
      )
      .run(profile.candidateProfileId, JSON.stringify(profile), now, updated);
    return profile;
  }

  updateProfile(candidateProfileId: string, updates: Partial<CandidateProfile>): CandidateProfile | null {
    const existing = this.findProfileById(candidateProfileId);
    if (!existing) return null;
    const updated: CandidateProfile = {
      ...existing,
      ...updates,
      candidateProfileId,
      lastUpdatedAtUtc: new Date(),
    };
    this.dbService.db
      .prepare(
        `UPDATE profiles SET payload_json = ?, updated_at = ? WHERE candidate_profile_id = ?`,
      )
      .run(JSON.stringify(updated), updated.lastUpdatedAtUtc.toISOString(), candidateProfileId);
    return updated;
  }

  findWorkExperiencesByProfileId(candidateProfileId: string): WorkExperienceEntry[] {
    const rows = this.dbService.db
      .prepare('SELECT payload_json FROM work_experiences WHERE candidate_profile_id = ? ORDER BY created_at ASC')
      .all(candidateProfileId) as Array<{ payload_json: string }>;
    return rows.map((r) => reviveCreatedAt<WorkExperienceEntry>(r.payload_json));
  }

  addWorkExperience(entry: WorkExperienceEntry): WorkExperienceEntry {
    this.dbService.db
      .prepare(
        `INSERT INTO work_experiences (work_experience_entry_id, candidate_profile_id, payload_json, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(
        entry.workExperienceEntryId,
        entry.candidateProfileId,
        JSON.stringify(entry),
        entry.createdAtUtc.toISOString(),
      );
    return entry;
  }

  removeWorkExperience(candidateProfileId: string, workExperienceEntryId: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM work_experiences WHERE candidate_profile_id = ? AND work_experience_entry_id = ?')
      .run(candidateProfileId, workExperienceEntryId);
    return Number(res.changes) > 0;
  }

  findEducationEntriesByProfileId(candidateProfileId: string): EducationEntry[] {
    const rows = this.dbService.db
      .prepare('SELECT payload_json FROM education_entries WHERE candidate_profile_id = ? ORDER BY created_at ASC')
      .all(candidateProfileId) as Array<{ payload_json: string }>;
    return rows.map((r) => reviveCreatedAt<EducationEntry>(r.payload_json));
  }

  addEducationEntry(entry: EducationEntry): EducationEntry {
    this.dbService.db
      .prepare(
        `INSERT INTO education_entries (education_entry_id, candidate_profile_id, payload_json, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(
        entry.educationEntryId,
        entry.candidateProfileId,
        JSON.stringify(entry),
        entry.createdAtUtc.toISOString(),
      );
    return entry;
  }

  removeEducationEntry(candidateProfileId: string, educationEntryId: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM education_entries WHERE candidate_profile_id = ? AND education_entry_id = ?')
      .run(candidateProfileId, educationEntryId);
    return Number(res.changes) > 0;
  }

  findSkillEntriesByProfileId(candidateProfileId: string): SkillEntry[] {
    const rows = this.dbService.db
      .prepare('SELECT payload_json FROM skill_entries WHERE candidate_profile_id = ? ORDER BY created_at ASC')
      .all(candidateProfileId) as Array<{ payload_json: string }>;
    return rows.map((r) => reviveCreatedAt<SkillEntry>(r.payload_json));
  }

  addSkillEntry(entry: SkillEntry): SkillEntry {
    this.dbService.db
      .prepare(
        `INSERT INTO skill_entries (skill_entry_id, candidate_profile_id, payload_json, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(
        entry.skillEntryId,
        entry.candidateProfileId,
        JSON.stringify(entry),
        entry.createdAtUtc.toISOString(),
      );
    return entry;
  }

  removeSkillEntry(candidateProfileId: string, skillEntryId: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM skill_entries WHERE candidate_profile_id = ? AND skill_entry_id = ?')
      .run(candidateProfileId, skillEntryId);
    return Number(res.changes) > 0;
  }

  findProjectEntriesByProfileId(candidateProfileId: string): ProjectEntry[] {
    const rows = this.dbService.db
      .prepare('SELECT payload_json FROM project_entries WHERE candidate_profile_id = ? ORDER BY created_at ASC')
      .all(candidateProfileId) as Array<{ payload_json: string }>;
    return rows.map((r) => reviveCreatedAt<ProjectEntry>(r.payload_json));
  }

  addProjectEntry(entry: ProjectEntry): ProjectEntry {
    this.dbService.db
      .prepare(
        `INSERT INTO project_entries (project_entry_id, candidate_profile_id, payload_json, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(
        entry.projectEntryId,
        entry.candidateProfileId,
        JSON.stringify(entry),
        entry.createdAtUtc.toISOString(),
      );
    return entry;
  }

  removeProjectEntry(candidateProfileId: string, projectEntryId: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM project_entries WHERE candidate_profile_id = ? AND project_entry_id = ?')
      .run(candidateProfileId, projectEntryId);
    return Number(res.changes) > 0;
  }

  findCertificationEntriesByProfileId(candidateProfileId: string): CertificationEntry[] {
    const rows = this.dbService.db
      .prepare('SELECT payload_json FROM certification_entries WHERE candidate_profile_id = ? ORDER BY created_at ASC')
      .all(candidateProfileId) as Array<{ payload_json: string }>;
    return rows.map((r) => reviveCreatedAt<CertificationEntry>(r.payload_json));
  }

  addCertificationEntry(entry: CertificationEntry): CertificationEntry {
    this.dbService.db
      .prepare(
        `INSERT INTO certification_entries (certification_entry_id, candidate_profile_id, payload_json, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(
        entry.certificationEntryId,
        entry.candidateProfileId,
        JSON.stringify(entry),
        entry.createdAtUtc.toISOString(),
      );
    return entry;
  }

  removeCertificationEntry(candidateProfileId: string, certificationEntryId: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM certification_entries WHERE candidate_profile_id = ? AND certification_entry_id = ?')
      .run(candidateProfileId, certificationEntryId);
    return Number(res.changes) > 0;
  }

  findResumeFilesByProfileId(candidateProfileId: string): ResumeFile[] {
    const rows = this.dbService.db
      .prepare(
        `SELECT resume_file_id, candidate_profile_id, label, file_path, original_filename, mime_type, extracted_text, tags_json, is_default, created_at
         FROM resume_files
         WHERE candidate_profile_id = ?
         ORDER BY is_default DESC, created_at ASC`,
      )
      .all(candidateProfileId) as Array<{
      resume_file_id: string;
      candidate_profile_id: string;
      label: string;
      file_path: string;
      original_filename: string | null;
      mime_type: string | null;
      extracted_text: string | null;
      tags_json: string;
      is_default: number;
      created_at: string;
    }>;

    return rows.map((r) => ({
      resumeFileId: r.resume_file_id,
      candidateProfileId: r.candidate_profile_id,
      label: r.label,
      filePath: r.file_path,
      originalFilename: r.original_filename,
      mimeType: r.mime_type,
      extractedText: r.extracted_text,
      tags: JSON.parse(r.tags_json || '[]') as string[],
      isDefault: Boolean(r.is_default),
      createdAtUtc: new Date(r.created_at),
    }));
  }

  findResumeFileById(candidateProfileId: string, resumeFileId: string): ResumeFile | null {
    return this.findResumeFilesByProfileId(candidateProfileId).find((f) => f.resumeFileId === resumeFileId) ?? null;
  }

  addResumeFile(entry: ResumeFile): ResumeFile {
    const existingCount = this.findResumeFilesByProfileId(entry.candidateProfileId).length;
    const isDefault = entry.isDefault || existingCount === 0;

    return this.dbService.transaction(() => {
      if (isDefault) {
        this.dbService.db
          .prepare('UPDATE resume_files SET is_default = 0 WHERE candidate_profile_id = ?')
          .run(entry.candidateProfileId);
      }
      this.dbService.db
        .prepare(
          `INSERT INTO resume_files (
             resume_file_id, candidate_profile_id, label, file_path,
             original_filename, mime_type, extracted_text, tags_json, is_default, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          entry.resumeFileId,
          entry.candidateProfileId,
          entry.label,
          entry.filePath,
          entry.originalFilename ?? null,
          entry.mimeType ?? null,
          entry.extractedText ?? null,
          JSON.stringify(entry.tags ?? []),
          isDefault ? 1 : 0,
          entry.createdAtUtc.toISOString(),
        );
      return { ...entry, isDefault };
    });
  }

  setDefaultResumeFile(candidateProfileId: string, resumeFileId: string): ResumeFile | null {
    return this.dbService.transaction(() => {
      const target = this.findResumeFileById(candidateProfileId, resumeFileId);
      if (!target) return null;
      this.dbService.db
        .prepare('UPDATE resume_files SET is_default = 0 WHERE candidate_profile_id = ?')
        .run(candidateProfileId);
      this.dbService.db
        .prepare('UPDATE resume_files SET is_default = 1 WHERE candidate_profile_id = ? AND resume_file_id = ?')
        .run(candidateProfileId, resumeFileId);
      return { ...target, isDefault: true };
    });
  }

  removeResumeFile(candidateProfileId: string, resumeFileId: string): boolean {
    const res = this.dbService.db
      .prepare('DELETE FROM resume_files WHERE candidate_profile_id = ? AND resume_file_id = ?')
      .run(candidateProfileId, resumeFileId);
    const removed = Number(res.changes) > 0;
    if (removed) {
      const remaining = this.findResumeFilesByProfileId(candidateProfileId);
      if (remaining.length > 0 && !remaining.some((r) => r.isDefault)) {
        this.setDefaultResumeFile(candidateProfileId, remaining[0]!.resumeFileId);
      }
    }
    return removed;
  }
}
