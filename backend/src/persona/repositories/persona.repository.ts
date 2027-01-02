import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { CandidateProfile } from '../models/candidate-profile.model';
import { SEEDED_PROFILE_BUNDLES } from '../utils/persona-seed.util';
import { WorkExperienceEntry } from '../models/work-experience-entry.model';
import { EducationEntry } from '../models/education-entry.model';
import { SkillEntry } from '../models/skill-entry.model';
import { ProjectEntry } from '../models/project-entry.model';
import { CertificationEntry } from '../models/certification-entry.model';
import { ResumeFile } from '../models/resume-file.model';

const PERSONA_DIR = join(process.cwd(), 'data');
const PERSONA_FILE = join(PERSONA_DIR, 'persona.json');

@Injectable()
export class PersonaRepository implements OnModuleInit {
  private readonly logger = new Logger(PersonaRepository.name);
  private readonly profiles = new Map<string, CandidateProfile>();
  private readonly workExperiences = new Map<string, WorkExperienceEntry[]>();
  private readonly educationEntries = new Map<string, EducationEntry[]>();
  private readonly skillEntries = new Map<string, SkillEntry[]>();
  private readonly projectEntries = new Map<string, ProjectEntry[]>();
  private readonly certificationEntries = new Map<string, CertificationEntry[]>();
  private readonly resumeFiles = new Map<string, ResumeFile[]>();

  onModuleInit(): void {
    // Seed all resume profiles first so they always exist even on a fresh install
    for (const bundle of SEEDED_PROFILE_BUNDLES) {
      const id = bundle.profile.candidateProfileId;
      this.profiles.set(id, { ...bundle.profile });
      this.workExperiences.set(id, [...bundle.workExperiences]);
      this.educationEntries.set(id, [...bundle.educationEntries]);
      this.skillEntries.set(id, [...bundle.skillEntries]);
      this.projectEntries.set(id, [...bundle.projectEntries]);
      this.certificationEntries.set(id, [...bundle.certificationEntries]);
      this.resumeFiles.set(id, [...bundle.resumeFiles]);
    }
    // Then overlay with any saved changes (user edits win over seed)
    if (existsSync(PERSONA_FILE)) {
      this.loadFromDisk();
    } else {
      this.persistToDisk();
      this.logger.log(`Persona seeded to disk: ${this.profiles.size} profile(s)`);
    }
  }

  findAllProfiles(): CandidateProfile[] {
    return Array.from(this.profiles.values()).sort((a, b) => {
      if (a.isPrimary && !b.isPrimary) return -1;
      if (!a.isPrimary && b.isPrimary) return 1;
      return 0;
    });
  }

  findProfileById(candidateProfileId: string): CandidateProfile | null {
    return this.profiles.get(candidateProfileId) ?? null;
  }

  saveProfile(profile: CandidateProfile): CandidateProfile {
    this.profiles.set(profile.candidateProfileId, profile);
    this.workExperiences.set(profile.candidateProfileId, []);
    this.educationEntries.set(profile.candidateProfileId, []);
    this.skillEntries.set(profile.candidateProfileId, []);
    this.projectEntries.set(profile.candidateProfileId, []);
    this.certificationEntries.set(profile.candidateProfileId, []);
    this.resumeFiles.set(profile.candidateProfileId, []);
    this.persistToDisk();
    return profile;
  }

  updateProfile(candidateProfileId: string, updates: Partial<CandidateProfile>): CandidateProfile | null {
    const existing = this.profiles.get(candidateProfileId);
    if (!existing) return null;
    const updated: CandidateProfile = { ...existing, ...updates, lastUpdatedAtUtc: new Date() };
    this.profiles.set(candidateProfileId, updated);
    this.persistToDisk();
    return updated;
  }

  findWorkExperiencesByProfileId(candidateProfileId: string): WorkExperienceEntry[] {
    return this.workExperiences.get(candidateProfileId) ?? [];
  }

  addWorkExperience(entry: WorkExperienceEntry): WorkExperienceEntry {
    const list = this.workExperiences.get(entry.candidateProfileId) ?? [];
    list.push(entry);
    this.workExperiences.set(entry.candidateProfileId, list);
    this.persistToDisk();
    return entry;
  }

  removeWorkExperience(candidateProfileId: string, workExperienceEntryId: string): boolean {
    const list = this.workExperiences.get(candidateProfileId) ?? [];
    const filtered = list.filter((e) => e.workExperienceEntryId !== workExperienceEntryId);
    if (filtered.length === list.length) return false;
    this.workExperiences.set(candidateProfileId, filtered);
    this.persistToDisk();
    return true;
  }

  findEducationEntriesByProfileId(candidateProfileId: string): EducationEntry[] {
    return this.educationEntries.get(candidateProfileId) ?? [];
  }

  addEducationEntry(entry: EducationEntry): EducationEntry {
    const list = this.educationEntries.get(entry.candidateProfileId) ?? [];
    list.push(entry);
    this.educationEntries.set(entry.candidateProfileId, list);
    this.persistToDisk();
    return entry;
  }

  removeEducationEntry(candidateProfileId: string, educationEntryId: string): boolean {
    const list = this.educationEntries.get(candidateProfileId) ?? [];
    const filtered = list.filter((e) => e.educationEntryId !== educationEntryId);
    if (filtered.length === list.length) return false;
    this.educationEntries.set(candidateProfileId, filtered);
    this.persistToDisk();
    return true;
  }

  findSkillEntriesByProfileId(candidateProfileId: string): SkillEntry[] {
    return this.skillEntries.get(candidateProfileId) ?? [];
  }

  addSkillEntry(entry: SkillEntry): SkillEntry {
    const list = this.skillEntries.get(entry.candidateProfileId) ?? [];
    list.push(entry);
    this.skillEntries.set(entry.candidateProfileId, list);
    this.persistToDisk();
    return entry;
  }

  removeSkillEntry(candidateProfileId: string, skillEntryId: string): boolean {
    const list = this.skillEntries.get(candidateProfileId) ?? [];
    const filtered = list.filter((e) => e.skillEntryId !== skillEntryId);
    if (filtered.length === list.length) return false;
    this.skillEntries.set(candidateProfileId, filtered);
    this.persistToDisk();
    return true;
  }

  findProjectEntriesByProfileId(candidateProfileId: string): ProjectEntry[] {
    return this.projectEntries.get(candidateProfileId) ?? [];
  }

  addProjectEntry(entry: ProjectEntry): ProjectEntry {
    const list = this.projectEntries.get(entry.candidateProfileId) ?? [];
    list.push(entry);
    this.projectEntries.set(entry.candidateProfileId, list);
    this.persistToDisk();
    return entry;
  }

  removeProjectEntry(candidateProfileId: string, projectEntryId: string): boolean {
    const list = this.projectEntries.get(candidateProfileId) ?? [];
    const filtered = list.filter((e) => e.projectEntryId !== projectEntryId);
    if (filtered.length === list.length) return false;
    this.projectEntries.set(candidateProfileId, filtered);
    this.persistToDisk();
    return true;
  }

  findCertificationEntriesByProfileId(candidateProfileId: string): CertificationEntry[] {
    return this.certificationEntries.get(candidateProfileId) ?? [];
  }

  addCertificationEntry(entry: CertificationEntry): CertificationEntry {
    const list = this.certificationEntries.get(entry.candidateProfileId) ?? [];
    list.push(entry);
    this.certificationEntries.set(entry.candidateProfileId, list);
    this.persistToDisk();
    return entry;
  }

  removeCertificationEntry(candidateProfileId: string, certificationEntryId: string): boolean {
    const list = this.certificationEntries.get(candidateProfileId) ?? [];
    const filtered = list.filter((e) => e.certificationEntryId !== certificationEntryId);
    if (filtered.length === list.length) return false;
    this.certificationEntries.set(candidateProfileId, filtered);
    this.persistToDisk();
    return true;
  }

  findResumeFilesByProfileId(candidateProfileId: string): ResumeFile[] {
    return this.resumeFiles.get(candidateProfileId) ?? [];
  }

  addResumeFile(entry: ResumeFile): ResumeFile {
    const list = this.resumeFiles.get(entry.candidateProfileId) ?? [];
    list.push(entry);
    this.resumeFiles.set(entry.candidateProfileId, list);
    this.persistToDisk();
    return entry;
  }

  removeResumeFile(candidateProfileId: string, resumeFileId: string): boolean {
    const list = this.resumeFiles.get(candidateProfileId) ?? [];
    const filtered = list.filter((e) => e.resumeFileId !== resumeFileId);
    if (filtered.length === list.length) return false;
    this.resumeFiles.set(candidateProfileId, filtered);
    this.persistToDisk();
    return true;
  }

  private loadFromDisk(): void {
    try {
      if (!existsSync(PERSONA_FILE)) return;
      const raw = readFileSync(PERSONA_FILE, 'utf8');
      const data = JSON.parse(raw) as {
        profiles?: CandidateProfile[];
        workExperiences?: Record<string, WorkExperienceEntry[]>;
        educationEntries?: Record<string, EducationEntry[]>;
        skillEntries?: Record<string, SkillEntry[]>;
        projectEntries?: Record<string, ProjectEntry[]>;
        certificationEntries?: Record<string, CertificationEntry[]>;
        resumeFiles?: Record<string, ResumeFile[]>;
      };
      for (const p of data.profiles ?? []) {
        this.profiles.set(p.candidateProfileId, {
          ...p,
          createdAtUtc: new Date(p.createdAtUtc),
          lastUpdatedAtUtc: new Date(p.lastUpdatedAtUtc),
        });
      }
      for (const [id, list] of Object.entries(data.workExperiences ?? {})) {
        this.workExperiences.set(id, list);
      }
      for (const [id, list] of Object.entries(data.educationEntries ?? {})) {
        this.educationEntries.set(id, list);
      }
      for (const [id, list] of Object.entries(data.skillEntries ?? {})) {
        this.skillEntries.set(id, list);
      }
      for (const [id, list] of Object.entries(data.projectEntries ?? {})) {
        this.projectEntries.set(id, list);
      }
      for (const [id, list] of Object.entries(data.certificationEntries ?? {})) {
        this.certificationEntries.set(id, list);
      }
      for (const [id, list] of Object.entries(data.resumeFiles ?? {})) {
        this.resumeFiles.set(id, list);
      }
      this.logger.log(`Persona loaded from disk: ${this.profiles.size} profile(s)`);
    } catch (err) {
      this.logger.warn(`Failed to load persona from disk: ${(err as Error).message}`);
    }
  }

  private persistToDisk(): void {
    try {
      mkdirSync(PERSONA_DIR, { recursive: true });
      const toRecord = <T>(m: Map<string, T[]>) => {
        const rec: Record<string, T[]> = {};
        for (const [k, v] of m.entries()) rec[k] = v;
        return rec;
      };
      const payload = {
        profiles: Array.from(this.profiles.values()),
        workExperiences: toRecord(this.workExperiences),
        educationEntries: toRecord(this.educationEntries),
        skillEntries: toRecord(this.skillEntries),
        projectEntries: toRecord(this.projectEntries),
        certificationEntries: toRecord(this.certificationEntries),
        resumeFiles: toRecord(this.resumeFiles),
      };
      writeFileSync(PERSONA_FILE, JSON.stringify(payload, null, 2), 'utf8');
    } catch (err) {
      this.logger.warn(`Failed to persist persona to disk: ${(err as Error).message}`);
    }
  }
}
