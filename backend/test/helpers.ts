import { rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { DatabaseService } from '../src/database/database.service';
import { CandidateProfile } from '../src/persona/models/candidate-profile.model';

export function createTempDbPath(prefix: string): string {
  return join(tmpdir(), `zapply-test-${prefix}-${randomUUID().slice(0, 8)}.db`);
}

export function createTestDb(prefix: string): { dbService: DatabaseService; dbPath: string } {
  const dbPath = createTempDbPath(prefix);
  process.env.ZAPPLY_DB_PATH = dbPath;
  const dbService = new DatabaseService();
  dbService.onModuleInit();
  return { dbService, dbPath };
}

export function cleanupTestDb(dbService: DatabaseService | null, dbPath: string): void {
  dbService?.close();
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      rmSync(`${dbPath}${suffix}`, { force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}

export function buildTestProfile(overrides: Partial<CandidateProfile> = {}): CandidateProfile {
  const now = new Date();
  return {
    candidateProfileId: 'prf_alex_01',
    firstName: 'Alex',
    middleName: null,
    lastName: 'Rivera',
    emailAddress: 'alex.rivera@example.com',
    phoneNumber: '+1-415-555-0199',
    locationCity: 'Seattle',
    locationStateOrRegion: 'WA',
    locationCountryCode: 'US',
    postalCode: '98101',
    linkedInProfileUrl: 'https://www.linkedin.com/in/alex-rivera-dev',
    githubProfileUrl: 'https://github.com/alexriveradev',
    personalWebsiteUrl: 'https://alexrivera.dev',
    professionalSummary: 'Backend & distributed systems engineer with 4 years of Go, TypeScript, and PostgreSQL.',
    yearsOfExperience: 4,
    earliestStartDate: 'Immediately',
    languages: ['English', 'Spanish'],
    targetJobTitles: ['Backend Software Engineer', 'Distributed Systems Engineer'],
    targetSeniorityLevels: ['mid', 'senior'],
    targetLocations: ['Seattle', 'San Francisco', 'Remote'],
    minimumAnnualSalaryUsd: 150000,
    isOpenToRemote: true,
    preferredCompanySizes: [],
    targetWorkExperienceTypes: [],
    excludedIndustries: [],
    excludedCompanies: [],
    maximumCommuteDistanceKm: 50,
    workAuthorization: {
      authorizedToWorkInUS: true,
      requiresVisaSponsorship: false,
    },
    demographics: {},
    onboardingCompleted: true,
    createdAtUtc: now,
    lastUpdatedAtUtc: now,
    ...overrides,
  };
}
