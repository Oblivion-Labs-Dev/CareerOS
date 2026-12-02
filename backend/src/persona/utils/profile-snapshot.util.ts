import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { resolveProjectRoot } from '../../database/database.service';
import { CandidateProfile } from '../models/candidate-profile.model';
import { CertificationEntry } from '../models/certification-entry.model';
import { EducationEntry } from '../models/education-entry.model';
import { ProjectEntry } from '../models/project-entry.model';
import { ResumeFile } from '../models/resume-file.model';
import { SkillEntry } from '../models/skill-entry.model';
import { WorkExperienceEntry } from '../models/work-experience-entry.model';

export interface ProfileSnapshotPayload {
  profile: CandidateProfile;
  workExperiences: WorkExperienceEntry[];
  educationEntries: EducationEntry[];
  skillEntries: SkillEntry[];
  projectEntries: ProjectEntry[];
  certificationEntries: CertificationEntry[];
  resumeFiles: ResumeFile[];
}

function groupSkillsByCategory(
  skills: SkillEntry[],
): Record<string, { skillEntryId: string; skillName: string; proficiencyLevel: string; yearsOfExperience: number | null }[]> {
  const grouped: ReturnType<typeof groupSkillsByCategory> = {};
  for (const skill of skills) {
    if (!grouped[skill.skillCategory]) grouped[skill.skillCategory] = [];
    grouped[skill.skillCategory]!.push({
      skillEntryId: skill.skillEntryId,
      skillName: skill.skillName,
      proficiencyLevel: skill.proficiencyLevel,
      yearsOfExperience: skill.yearsOfExperience,
    });
  }
  return grouped;
}

export function writeProfileSnapshot(payload: ProfileSnapshotPayload): void {
  const { profile, workExperiences, educationEntries, skillEntries, projectEntries, certificationEntries, resumeFiles } = payload;

  const snapshot = {
    snapshotGeneratedAtUtc: new Date().toISOString(),
    candidateProfileId: profile.candidateProfileId,

    identity: {
      firstName: profile.firstName,
      middleName: profile.middleName,
      lastName: profile.lastName,
      displayName: [profile.firstName, profile.middleName, profile.lastName].filter(Boolean).join(' '),
      emailAddress: profile.emailAddress,
      phoneNumber: profile.phoneNumber,
      location: {
        city: profile.locationCity,
        stateOrRegion: profile.locationStateOrRegion,
        countryCode: profile.locationCountryCode,
      },
      linkedInProfileUrl: profile.linkedInProfileUrl,
      githubProfileUrl: profile.githubProfileUrl,
      personalWebsiteUrl: profile.personalWebsiteUrl,
    },

    professionalSummary: profile.professionalSummary,

    jobSearchPreferences: {
      targetJobTitles: profile.targetJobTitles,
      targetLocations: profile.targetLocations,
      minimumAnnualSalaryUsd: profile.minimumAnnualSalaryUsd,
      isOpenToRemote: profile.isOpenToRemote,
      preferredCompanySizes: profile.preferredCompanySizes,
      targetWorkExperienceTypes: profile.targetWorkExperienceTypes,
      excludedIndustries: profile.excludedIndustries,
      maximumCommuteDistanceKm: profile.maximumCommuteDistanceKm,
    },

    workExperience: workExperiences.map((job) => ({
      workExperienceEntryId: job.workExperienceEntryId,
      companyName: job.companyName,
      jobTitle: job.jobTitle,
      workExperienceType: job.workExperienceType,
      period: {
        startDateMonthYear: job.startDateMonthYear,
        endDateMonthYear: job.endDateMonthYear,
        isCurrent: job.isCurrent,
      },
      location: {
        city: job.locationCity,
        countryCode: job.locationCountryCode,
        isRemote: job.isRemote,
      },
      responsibilitiesAndAchievements: job.responsibilitiesAndAchievements,
    })),

    education: educationEntries.map((edu) => ({
      educationEntryId: edu.educationEntryId,
      institutionName: edu.institutionName,
      degreeTitle: edu.degreeTitle,
      fieldOfStudy: edu.fieldOfStudy,
      period: {
        startYear: edu.startYear,
        graduationYear: edu.graduationYear,
      },
      gpaScore: edu.gpaScore,
      relevantCoursework: edu.relevantCoursework,
    })),

    skills: groupSkillsByCategory(skillEntries),

    projects: projectEntries.map((proj) => ({
      projectEntryId: proj.projectEntryId,
      projectName: proj.projectName,
      projectDescription: proj.projectDescription,
      technologiesUsed: proj.technologiesUsed,
      links: {
        projectUrl: proj.projectUrl,
        repositoryUrl: proj.repositoryUrl,
      },
      period: {
        startDateMonthYear: proj.startDateMonthYear,
        endDateMonthYear: proj.endDateMonthYear,
        isCurrent: proj.isCurrent,
      },
    })),

    certifications: certificationEntries.map((cert) => ({
      certificationEntryId: cert.certificationEntryId,
      certificationName: cert.certificationName,
      issuingOrganization: cert.issuingOrganization,
      issuedDateMonthYear: cert.issuedDateMonthYear,
      expirationDateMonthYear: cert.expirationDateMonthYear,
      credentialId: cert.credentialId,
      credentialUrl: cert.credentialUrl,
    })),

    resumeFiles: resumeFiles.map((f) => ({
      resumeFileId: f.resumeFileId,
      label: f.label,
      filePath: f.filePath,
      isDefault: f.isDefault,
      createdAtUtc: f.createdAtUtc,
    })),
  };

  try {
    const lunovaRoot = resolveProjectRoot();
    const snapshotPath = resolve(lunovaRoot, 'data', 'zapply-profile-snapshot.json');
    mkdirSync(dirname(snapshotPath), { recursive: true });
    writeFileSync(snapshotPath, JSON.stringify(snapshot, null, 2), 'utf-8');
  } catch (err) {
    console.error('[Persona] Failed to write profile snapshot:', err);
  }
}
