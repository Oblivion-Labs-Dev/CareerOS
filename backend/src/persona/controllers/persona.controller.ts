import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { existsSync } from 'fs';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { PersonaService } from '../services/persona.service';
import { PERSONA_ROUTES } from '../routes/persona.routes';
import { CreateCandidateProfileInput } from '../interfaces/create-candidate-profile.interface';
import { UpdateCandidateProfileInput } from '../interfaces/update-candidate-profile.interface';
import { AddWorkExperienceInput } from '../interfaces/add-work-experience.interface';
import { AddEducationEntryInput } from '../interfaces/add-education-entry.interface';
import { AddSkillEntryInput } from '../interfaces/add-skill-entry.interface';
import { AddProjectEntryInput } from '../interfaces/add-project-entry.interface';
import { AddCertificationEntryInput } from '../interfaces/add-certification-entry.interface';
import { AddResumeFileInput } from '../interfaces/add-resume-file.interface';

interface MulterMemoryFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

@Controller(PERSONA_ROUTES.BASE)
export class PersonaController {
  constructor(private readonly personaService: PersonaService) {}

  @Get(PERSONA_ROUTES.PROFILES)
  getProfiles() {
    return this.personaService.getAllProfiles();
  }

  @Post(PERSONA_ROUTES.PROFILES)
  @HttpCode(HttpStatus.CREATED)
  createProfile(@Body() input: CreateCandidateProfileInput) {
    return this.personaService.createProfile(input);
  }

  @Post(PERSONA_ROUTES.RESUMES_PARSE)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  parseResume(@UploadedFile() file?: MulterMemoryFile) {
    if (!file) {
      throw new BadRequestException('Please attach a resume file (PDF, DOCX, or TXT).');
    }
    return this.personaService.parseUploadedResume(file.buffer, file.originalname, file.mimetype);
  }

  @Get(PERSONA_ROUTES.PROFILE_BY_ID)
  getProfile(@Param('candidateProfileId') candidateProfileId: string) {
    return this.personaService.getProfileById(candidateProfileId);
  }

  @Patch(PERSONA_ROUTES.PROFILE_BY_ID)
  updateProfile(
    @Param('candidateProfileId') candidateProfileId: string,
    @Body() input: UpdateCandidateProfileInput,
  ) {
    return this.personaService.updateProfile(candidateProfileId, input);
  }

  @Post(PERSONA_ROUTES.WORK_EXPERIENCE)
  @HttpCode(HttpStatus.CREATED)
  addWorkExperience(
    @Param('candidateProfileId') candidateProfileId: string,
    @Body() input: AddWorkExperienceInput,
  ) {
    return this.personaService.addWorkExperience(candidateProfileId, input);
  }

  @Get(PERSONA_ROUTES.WORK_EXPERIENCE)
  getWorkExperiences(@Param('candidateProfileId') candidateProfileId: string) {
    return this.personaService.getWorkExperiences(candidateProfileId);
  }

  @Delete(PERSONA_ROUTES.WORK_EXPERIENCE_BY_ID)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeWorkExperience(
    @Param('candidateProfileId') candidateProfileId: string,
    @Param('workExperienceEntryId') workExperienceEntryId: string,
  ) {
    this.personaService.removeWorkExperience(candidateProfileId, workExperienceEntryId);
  }

  @Post(PERSONA_ROUTES.EDUCATION)
  @HttpCode(HttpStatus.CREATED)
  addEducationEntry(
    @Param('candidateProfileId') candidateProfileId: string,
    @Body() input: AddEducationEntryInput,
  ) {
    return this.personaService.addEducationEntry(candidateProfileId, input);
  }

  @Get(PERSONA_ROUTES.EDUCATION)
  getEducationEntries(@Param('candidateProfileId') candidateProfileId: string) {
    return this.personaService.getEducationEntries(candidateProfileId);
  }

  @Delete(PERSONA_ROUTES.EDUCATION_BY_ID)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeEducationEntry(
    @Param('candidateProfileId') candidateProfileId: string,
    @Param('educationEntryId') educationEntryId: string,
  ) {
    this.personaService.removeEducationEntry(candidateProfileId, educationEntryId);
  }

  @Post(PERSONA_ROUTES.SKILLS)
  @HttpCode(HttpStatus.CREATED)
  addSkillEntry(
    @Param('candidateProfileId') candidateProfileId: string,
    @Body() input: AddSkillEntryInput,
  ) {
    return this.personaService.addSkillEntry(candidateProfileId, input);
  }

  @Get(PERSONA_ROUTES.SKILLS)
  getSkillEntries(@Param('candidateProfileId') candidateProfileId: string) {
    return this.personaService.getSkillEntries(candidateProfileId);
  }

  @Delete(PERSONA_ROUTES.SKILL_BY_ID)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeSkillEntry(
    @Param('candidateProfileId') candidateProfileId: string,
    @Param('skillEntryId') skillEntryId: string,
  ) {
    this.personaService.removeSkillEntry(candidateProfileId, skillEntryId);
  }

  @Post(PERSONA_ROUTES.PROJECTS)
  @HttpCode(HttpStatus.CREATED)
  addProjectEntry(
    @Param('candidateProfileId') candidateProfileId: string,
    @Body() input: AddProjectEntryInput,
  ) {
    return this.personaService.addProjectEntry(candidateProfileId, input);
  }

  @Get(PERSONA_ROUTES.PROJECTS)
  getProjectEntries(@Param('candidateProfileId') candidateProfileId: string) {
    return this.personaService.getProjectEntries(candidateProfileId);
  }

  @Delete(PERSONA_ROUTES.PROJECT_BY_ID)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeProjectEntry(
    @Param('candidateProfileId') candidateProfileId: string,
    @Param('projectEntryId') projectEntryId: string,
  ) {
    this.personaService.removeProjectEntry(candidateProfileId, projectEntryId);
  }

  @Post(PERSONA_ROUTES.CERTIFICATIONS)
  @HttpCode(HttpStatus.CREATED)
  addCertificationEntry(
    @Param('candidateProfileId') candidateProfileId: string,
    @Body() input: AddCertificationEntryInput,
  ) {
    return this.personaService.addCertificationEntry(candidateProfileId, input);
  }

  @Get(PERSONA_ROUTES.CERTIFICATIONS)
  getCertificationEntries(@Param('candidateProfileId') candidateProfileId: string) {
    return this.personaService.getCertificationEntries(candidateProfileId);
  }

  @Delete(PERSONA_ROUTES.CERTIFICATION_BY_ID)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeCertificationEntry(
    @Param('candidateProfileId') candidateProfileId: string,
    @Param('certificationEntryId') certificationEntryId: string,
  ) {
    this.personaService.removeCertificationEntry(candidateProfileId, certificationEntryId);
  }

  @Post(PERSONA_ROUTES.RESUME_FILES)
  @HttpCode(HttpStatus.CREATED)
  addResumeFile(
    @Param('candidateProfileId') candidateProfileId: string,
    @Body() input: AddResumeFileInput,
  ) {
    return this.personaService.addResumeFile(candidateProfileId, input);
  }

  @Post(PERSONA_ROUTES.RESUME_FILES_UPLOAD)
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 15 * 1024 * 1024 },
    }),
  )
  uploadResumeFile(
    @Param('candidateProfileId') candidateProfileId: string,
    @UploadedFile() file?: MulterMemoryFile,
    @Body('label') label?: string,
    @Body('tags') tagsRaw?: string,
    @Body('isDefault') isDefaultRaw?: string,
  ) {
    if (!file) {
      throw new BadRequestException('Please attach a resume file (PDF, DOCX, or TXT).');
    }
    const tags = tagsRaw
      ? tagsRaw.split(',').map((t) => t.trim()).filter(Boolean)
      : [];
    const isDefault = isDefaultRaw === 'true' || isDefaultRaw === '1';
    return this.personaService.uploadResumeFile(candidateProfileId, file, {
      label,
      tags,
      isDefault,
    });
  }

  @Get(PERSONA_ROUTES.RESUME_FILES)
  getResumeFiles(@Param('candidateProfileId') candidateProfileId: string) {
    return this.personaService.getResumeFiles(candidateProfileId);
  }

  @Patch(PERSONA_ROUTES.RESUME_FILE_DEFAULT)
  setDefaultResumeFile(
    @Param('candidateProfileId') candidateProfileId: string,
    @Param('resumeFileId') resumeFileId: string,
  ) {
    return this.personaService.setDefaultResumeFile(candidateProfileId, resumeFileId);
  }

  @Get(PERSONA_ROUTES.RESUME_FILE_DOWNLOAD)
  downloadResumeFile(
    @Param('candidateProfileId') candidateProfileId: string,
    @Param('resumeFileId') resumeFileId: string,
    @Res() res: Response,
  ) {
    const file = this.personaService.getResumeFileById(candidateProfileId, resumeFileId);
    if (!file.filePath || !existsSync(file.filePath)) {
      throw new NotFoundException('Resume file not found on disk.');
    }
    res.sendFile(file.filePath);
  }

  @Delete(PERSONA_ROUTES.RESUME_FILE_BY_ID)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeResumeFile(
    @Param('candidateProfileId') candidateProfileId: string,
    @Param('resumeFileId') resumeFileId: string,
  ) {
    this.personaService.removeResumeFile(candidateProfileId, resumeFileId);
  }

  @Post(PERSONA_ROUTES.RESUME_MATCH)
  computeResumeMatch(
    @Param('candidateProfileId') candidateProfileId: string,
    @Body() body: { jobTitle: string; descriptionText: string; resumeFileId?: string },
  ) {
    return this.personaService.computeResumeAtsMatch(
      candidateProfileId,
      body.jobTitle ?? '',
      body.descriptionText ?? '',
      body.resumeFileId,
    );
  }
}
