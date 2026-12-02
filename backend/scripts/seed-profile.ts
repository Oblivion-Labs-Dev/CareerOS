import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { PersonaModule } from '../src/persona/persona.module';
import { PersonaService } from '../src/persona/services/persona.service';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const personaService = app.select(PersonaModule).get(PersonaService);

  const profiles = personaService.getAllProfiles();
  if (profiles.length === 0) {
    console.log('\n  Zapply — No candidate profile found yet. Onboard via the UI first.\n');
    await app.close();
    return;
  }
  const profileId = profiles[0]!.candidateProfileId;
  const profile = personaService.getProfileById(profileId);

  const work = personaService.getWorkExperiences(profileId);
  const education = personaService.getEducationEntries(profileId);
  const skills = personaService.getSkillEntries(profileId);
  const projects = personaService.getProjectEntries(profileId);
  const certifications = personaService.getCertificationEntries(profileId);
  const resumeFiles = personaService.getResumeFiles(profileId);

  const line = '─'.repeat(60);

  console.log(`\n${line}`);
  console.log('  LUNOVA — CANDIDATE PROFILE');
  console.log(line);

  const displayName = [profile.firstName, profile.middleName, profile.lastName].filter(Boolean).join(' ');
  console.log(`\nID           ${profile.candidateProfileId}`);
  console.log(`Name         ${displayName}`);
  console.log(`Email        ${profile.emailAddress}`);
  console.log(`Phone        ${profile.phoneNumber}`);
  console.log(`Location     ${profile.locationCity}, ${profile.locationStateOrRegion}, ${profile.locationCountryCode}`);
  console.log(`LinkedIn     ${profile.linkedInProfileUrl}`);
  console.log(`GitHub       ${profile.githubProfileUrl}`);
  console.log(`Portfolio    ${profile.personalWebsiteUrl}`);

  console.log(`\nSummary`);
  console.log(`  ${profile.professionalSummary}`);

  console.log(`\nJob Preferences`);
  console.log(`  Titles       ${profile.targetJobTitles.join(', ')}`);
  console.log(`  Locations    ${profile.targetLocations.join(', ')}`);
  console.log(`  Remote       ${profile.isOpenToRemote ? 'Yes' : 'No'}`);
  console.log(`  Min Salary   $${profile.minimumAnnualSalaryUsd.toLocaleString()}/yr`);
  console.log(`  Company Size ${profile.preferredCompanySizes.join(', ')}`);
  console.log(`  Work Types   ${profile.targetWorkExperienceTypes.join(', ')}`);

  console.log(`\n${line}`);
  console.log(`  WORK EXPERIENCE (${work.length})`);
  console.log(line);
  for (const [i, job] of work.entries()) {
    const end = job.isCurrent ? 'Present' : (job.endDateMonthYear ?? '—');
    console.log(`\n  [${i + 1}] ${job.companyName} — ${job.jobTitle}`);
    console.log(`      ${job.workExperienceType} | ${job.startDateMonthYear} → ${end}`);
    console.log(`      ${job.locationCity}, ${job.locationCountryCode} | Remote: ${job.isRemote ? 'Yes' : 'No'}`);
    for (const bullet of job.responsibilitiesAndAchievements) {
      console.log(`      • ${bullet}`);
    }
  }

  console.log(`\n${line}`);
  console.log(`  EDUCATION (${education.length})`);
  console.log(line);
  for (const [i, edu] of education.entries()) {
    const gpa = edu.gpaScore != null ? ` | GPA ${edu.gpaScore}` : '';
    console.log(`\n  [${i + 1}] ${edu.degreeTitle} in ${edu.fieldOfStudy}`);
    console.log(`      ${edu.institutionName} | ${edu.startYear}–${edu.graduationYear}${gpa}`);
  }

  console.log(`\n${line}`);
  console.log(`  SKILLS (${skills.length})`);
  console.log(line);
  const byCategory = skills.reduce<Record<string, string[]>>((acc, s) => {
    if (!acc[s.skillCategory]) acc[s.skillCategory] = [];
    acc[s.skillCategory]!.push(`${s.skillName} (${s.proficiencyLevel})`);
    return acc;
  }, {});
  for (const [category, entries] of Object.entries(byCategory)) {
    console.log(`\n  ${category}`);
    console.log(`    ${entries.join(', ')}`);
  }

  console.log(`\n${line}`);
  console.log(`  PROJECTS (${projects.length})`);
  console.log(line);
  for (const [i, proj] of projects.entries()) {
    const end = proj.isCurrent ? 'Present' : (proj.endDateMonthYear ?? '—');
    const repo = proj.repositoryUrl ?? proj.projectUrl ?? '—';
    console.log(`\n  [${i + 1}] ${proj.projectName}  ${proj.startDateMonthYear} → ${end}`);
    console.log(`      ${repo}`);
    console.log(`      ${proj.projectDescription}`);
    console.log(`      Stack: ${proj.technologiesUsed.join(', ')}`);
  }

  console.log(`\n${line}`);
  console.log(`  CERTIFICATIONS (${certifications.length})`);
  console.log(line);
  if (certifications.length === 0) {
    console.log('  None yet.');
  }

  console.log(`\n${line}`);
  console.log(`  RESUME FILES (${resumeFiles.length})`);
  console.log(line);
  for (const [i, f] of resumeFiles.entries()) {
    console.log(`\n  [${i + 1}] ${f.label}${f.isDefault ? ' [default]' : ''}`);
    console.log(`      ${f.filePath}`);
    console.log(`      ID: ${f.resumeFileId}`);
  }

  console.log(`\n${'─'.repeat(60)}`);
  console.log('  Profile loaded. Use this ID for all API calls:');
  console.log(`  ${profile.candidateProfileId}`);
  console.log(`${'─'.repeat(60)}\n`);

  await app.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
