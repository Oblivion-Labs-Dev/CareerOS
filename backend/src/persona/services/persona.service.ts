import { Injectable, NotFoundException } from '@nestjs/common';
import { PERSONA_CONFIG } from '../config/persona.config';
import { AddCertificationEntryInput } from '../interfaces/add-certification-entry.interface';
import { AddEducationEntryInput } from '../interfaces/add-education-entry.interface';
import { AddProjectEntryInput } from '../interfaces/add-project-entry.interface';
import { AddResumeFileInput } from '../interfaces/add-resume-file.interface';
import { AddSkillEntryInput } from '../interfaces/add-skill-entry.interface';
import { AddWorkExperienceInput } from '../interfaces/add-work-experience.interface';
import { CreateCandidateProfileInput } from '../interfaces/create-candidate-profile.interface';
import { UpdateCandidateProfileInput } from '../interfaces/update-candidate-profile.interface';
import { CandidateProfile } from '../models/candidate-profile.model';
import { CertificationEntry } from '../models/certification-entry.model';
import { EducationEntry } from '../models/education-entry.model';
import { ProjectEntry } from '../models/project-entry.model';
import { ResumeFile } from '../models/resume-file.model';
import { SkillEntry } from '../models/skill-entry.model';
import { WorkExperienceEntry } from '../models/work-experience-entry.model';
import { PersonaRepository } from '../repositories/persona.repository';
import {
  generateCandidateProfileId,
  generateCertificationEntryId,
  generateEducationEntryId,
  generateProjectEntryId,
  generateResumeFileId,
  generateSkillEntryId,
  generateWorkExperienceEntryId,
} from '../utils/persona-id.util';
import { writeProfileSnapshot } from '../utils/profile-snapshot.util';

@Injectable()
export class PersonaService {
  constructor(private readonly personaRepository: PersonaRepository) {
    this.refreshSnapshot(PERSONA_CONFIG.seededCandidateProfileId);
  }

  getAllProfiles(): CandidateProfile[] {
    return this.personaRepository.findAllProfiles();
  }

  createProfile(input: CreateCandidateProfileInput): CandidateProfile {
    const now = new Date();
    const profile: CandidateProfile = {
      ...input,
      candidateProfileId: generateCandidateProfileId(),
      createdAtUtc: now,
      lastUpdatedAtUtc: now,
    };
    const saved = this.personaRepository.saveProfile(profile);
    this.refreshSnapshot(saved.candidateProfileId);
    return saved;
  }

  getProfileById(candidateProfileId: string): CandidateProfile {
    const profile = this.personaRepository.findProfileById(candidateProfileId);
    if (!profile) throw new NotFoundException(`CandidateProfile ${candidateProfileId} not found`);
    return profile;
  }

  updateProfile(candidateProfileId: string, input: UpdateCandidateProfileInput): CandidateProfile {
    const updated = this.personaRepository.updateProfile(candidateProfileId, input);
    if (!updated) throw new NotFoundException(`CandidateProfile ${candidateProfileId} not found`);
    this.refreshSnapshot(candidateProfileId);
    return updated;
  }

  addWorkExperience(candidateProfileId: string, input: AddWorkExperienceInput): WorkExperienceEntry {
    this.requireProfile(candidateProfileId);
    const entry: WorkExperienceEntry = {
      ...input,
      workExperienceEntryId: generateWorkExperienceEntryId(),
      candidateProfileId,
      createdAtUtc: new Date(),
    };
    const saved = this.personaRepository.addWorkExperience(entry);
    this.refreshSnapshot(candidateProfileId);
    return saved;
  }

  getWorkExperiences(candidateProfileId: string): WorkExperienceEntry[] {
    this.requireProfile(candidateProfileId);
    return this.personaRepository.findWorkExperiencesByProfileId(candidateProfileId);
  }

  removeWorkExperience(candidateProfileId: string, workExperienceEntryId: string): void {
    const removed = this.personaRepository.removeWorkExperience(candidateProfileId, workExperienceEntryId);
    if (!removed) throw new NotFoundException(`WorkExperienceEntry ${workExperienceEntryId} not found`);
    this.refreshSnapshot(candidateProfileId);
  }

  addEducationEntry(candidateProfileId: string, input: AddEducationEntryInput): EducationEntry {
    this.requireProfile(candidateProfileId);
    const entry: EducationEntry = {
      ...input,
      educationEntryId: generateEducationEntryId(),
      candidateProfileId,
      createdAtUtc: new Date(),
    };
    const saved = this.personaRepository.addEducationEntry(entry);
    this.refreshSnapshot(candidateProfileId);
    return saved;
  }

  getEducationEntries(candidateProfileId: string): EducationEntry[] {
    this.requireProfile(candidateProfileId);
    return this.personaRepository.findEducationEntriesByProfileId(candidateProfileId);
  }

  removeEducationEntry(candidateProfileId: string, educationEntryId: string): void {
    const removed = this.personaRepository.removeEducationEntry(candidateProfileId, educationEntryId);
    if (!removed) throw new NotFoundException(`EducationEntry ${educationEntryId} not found`);
    this.refreshSnapshot(candidateProfileId);
  }

  addSkillEntry(candidateProfileId: string, input: AddSkillEntryInput): SkillEntry {
    this.requireProfile(candidateProfileId);
    const entry: SkillEntry = {
      ...input,
      skillEntryId: generateSkillEntryId(),
      candidateProfileId,
      createdAtUtc: new Date(),
    };
    const saved = this.personaRepository.addSkillEntry(entry);
    this.refreshSnapshot(candidateProfileId);
    return saved;
  }

  getSkillEntries(candidateProfileId: string): SkillEntry[] {
    this.requireProfile(candidateProfileId);
    return this.personaRepository.findSkillEntriesByProfileId(candidateProfileId);
  }

  removeSkillEntry(candidateProfileId: string, skillEntryId: string): void {
    const removed = this.personaRepository.removeSkillEntry(candidateProfileId, skillEntryId);
    if (!removed) throw new NotFoundException(`SkillEntry ${skillEntryId} not found`);
    this.refreshSnapshot(candidateProfileId);
  }

  addProjectEntry(candidateProfileId: string, input: AddProjectEntryInput): ProjectEntry {
    this.requireProfile(candidateProfileId);
    const entry: ProjectEntry = {
      ...input,
      projectEntryId: generateProjectEntryId(),
      candidateProfileId,
      createdAtUtc: new Date(),
    };
    const saved = this.personaRepository.addProjectEntry(entry);
    this.refreshSnapshot(candidateProfileId);
    return saved;
  }

  getProjectEntries(candidateProfileId: string): ProjectEntry[] {
    this.requireProfile(candidateProfileId);
    return this.personaRepository.findProjectEntriesByProfileId(candidateProfileId);
  }

  removeProjectEntry(candidateProfileId: string, projectEntryId: string): void {
    const removed = this.personaRepository.removeProjectEntry(candidateProfileId, projectEntryId);
    if (!removed) throw new NotFoundException(`ProjectEntry ${projectEntryId} not found`);
    this.refreshSnapshot(candidateProfileId);
  }

  addCertificationEntry(candidateProfileId: string, input: AddCertificationEntryInput): CertificationEntry {
    this.requireProfile(candidateProfileId);
    const entry: CertificationEntry = {
      ...input,
      certificationEntryId: generateCertificationEntryId(),
      candidateProfileId,
      createdAtUtc: new Date(),
    };
    const saved = this.personaRepository.addCertificationEntry(entry);
    this.refreshSnapshot(candidateProfileId);
    return saved;
  }

  getCertificationEntries(candidateProfileId: string): CertificationEntry[] {
    this.requireProfile(candidateProfileId);
    return this.personaRepository.findCertificationEntriesByProfileId(candidateProfileId);
  }

  removeCertificationEntry(candidateProfileId: string, certificationEntryId: string): void {
    const removed = this.personaRepository.removeCertificationEntry(candidateProfileId, certificationEntryId);
    if (!removed) throw new NotFoundException(`CertificationEntry ${certificationEntryId} not found`);
    this.refreshSnapshot(candidateProfileId);
  }

  addResumeFile(candidateProfileId: string, input: AddResumeFileInput): ResumeFile {
    this.requireProfile(candidateProfileId);
    const entry: ResumeFile = {
      ...input,
      resumeFileId: generateResumeFileId(),
      candidateProfileId,
      createdAtUtc: new Date(),
    };
    const saved = this.personaRepository.addResumeFile(entry);
    this.refreshSnapshot(candidateProfileId);
    return saved;
  }

  getResumeFiles(candidateProfileId: string): ResumeFile[] {
    this.requireProfile(candidateProfileId);
    return this.personaRepository.findResumeFilesByProfileId(candidateProfileId);
  }

  removeResumeFile(candidateProfileId: string, resumeFileId: string): void {
    const removed = this.personaRepository.removeResumeFile(candidateProfileId, resumeFileId);
    if (!removed) throw new NotFoundException(`ResumeFile ${resumeFileId} not found`);
    this.refreshSnapshot(candidateProfileId);
  }

  private requireProfile(candidateProfileId: string): void {
    const profile = this.personaRepository.findProfileById(candidateProfileId);
    if (!profile) throw new NotFoundException(`CandidateProfile ${candidateProfileId} not found`);
  }

  private refreshSnapshot(candidateProfileId: string): void {
    const profile = this.personaRepository.findProfileById(candidateProfileId);
    if (!profile) return;
    writeProfileSnapshot({
      profile,
      workExperiences: this.personaRepository.findWorkExperiencesByProfileId(candidateProfileId),
      educationEntries: this.personaRepository.findEducationEntriesByProfileId(candidateProfileId),
      skillEntries: this.personaRepository.findSkillEntriesByProfileId(candidateProfileId),
      projectEntries: this.personaRepository.findProjectEntriesByProfileId(candidateProfileId),
      certificationEntries: this.personaRepository.findCertificationEntriesByProfileId(candidateProfileId),
      resumeFiles: this.personaRepository.findResumeFilesByProfileId(candidateProfileId),
    });
  }
}
