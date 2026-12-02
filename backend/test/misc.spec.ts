import { afterAll, describe, expect, it } from 'vitest';
import { DatabaseService } from '../src/database/database.service';
import { MiscRepository } from '../src/misc/repositories/misc.repository';
import { MiscService } from '../src/misc/services/misc.service';
import { PersonaRepository } from '../src/persona/repositories/persona.repository';
import { PersonaService } from '../src/persona/services/persona.service';
import { ResumeParserService } from '../src/persona/services/resume-parser.service';
import { cleanupTestDb, createTestDb } from './helpers';

describe('MiscService (Retained CareerOS & Lunova Features)', () => {
  let dbService: DatabaseService | null = null;
  let dbPath = '';

  afterAll(() => {
    cleanupTestDb(dbService, dbPath);
  });

  it('supports CRUD, grounded Resume Tailor, Cover Letter Studio, and Diagnostics cleanly', () => {
    const setup = createTestDb('misc');
    dbService = setup.dbService;
    dbPath = setup.dbPath;

    const resumeParser = new ResumeParserService();
    const personaRepo = new PersonaRepository(dbService);
    const personaService = new PersonaService(personaRepo, resumeParser);
    const profile = personaService.createProfile({
      firstName: 'Alex',
      middleName: null,
      lastName: 'Rivera',
      emailAddress: 'alex.rivera@example.com',
      phoneNumber: '+1-415-555-0199',
      locationCity: 'Seattle',
      locationStateOrRegion: 'WA',
      locationCountryCode: 'US',
      linkedInProfileUrl: 'https://linkedin.com/in/alex-rivera-dev',
      githubProfileUrl: 'https://github.com/alexriveradev',
      personalWebsiteUrl: null,
      professionalSummary: 'Backend systems engineer working with Go, Kafka, PostgreSQL, and Kubernetes.',
      targetJobTitles: ['Backend Software Engineer'],
      targetSeniorityLevels: ['mid', 'senior'],
      targetLocations: ['Seattle', 'Remote'],
      minimumAnnualSalaryUsd: 0,
      isOpenToRemote: true,
      preferredCompanySizes: [],
      targetWorkExperienceTypes: [],
      excludedIndustries: [],
      excludedCompanies: [],
      maximumCommuteDistanceKm: 50,
      onboardingCompleted: true,
    });

    const miscRepo = new MiscRepository(dbService);
    const misc = new MiscService(miscRepo, dbService, personaService, resumeParser);

    // 1. Story Corpus / Accomplishments
    const story = misc.createAccomplishment({
      candidateProfileId: profile.candidateProfileId,
      title: 'Scaled Kafka telemetry pipeline',
      category: 'Distributed Systems',
      action: 'Partitioned Kafka consumers and tuned PostgreSQL batch upserts',
      result: 'Cut p99 latency by 42%',
      metrics: ['42% p99 drop', '40k RPS'],
      skills: ['Go', 'Kafka', 'PostgreSQL', 'Kubernetes'],
      companyName: 'Northstar Cloud',
    });
    expect(misc.listAccomplishments(profile.candidateProfileId)).toHaveLength(1);

    // 2. Resume Tailor ranks relevant story & checks ATS match
    const tailored = misc.tailorResumeForJob({
      candidateProfileId: profile.candidateProfileId,
      jobTitle: 'Backend Distributed Systems Engineer',
      descriptionText: 'Build Go, Kafka, PostgreSQL, and Kubernetes pipelines at scale.',
    });
    expect(tailored.recommendedStories[0]?.accomplishmentId).toBe(story.accomplishmentId);
    expect(tailored.recommendedStories[0]?.relevanceScore).toBeGreaterThan(0);

    // 3. Grounded Cover Letter Studio
    const letter = misc.generateCoverLetter({
      candidateProfileId: profile.candidateProfileId,
      companyName: 'Acme Cloud',
      jobTitle: 'Backend Engineer',
      jobDescription: 'Go and Kafka distributed systems',
    });
    expect(letter.content).toContain('Alex Rivera');
    expect(letter.content).toContain('Acme Cloud');
    expect(letter.content).toContain('Partitioned Kafka consumers');
    expect(misc.listCoverLetters(profile.candidateProfileId)).toHaveLength(1);

    // 4. Referrals, Target Companies, Markets, Interview Prep
    const ref = misc.createReferral({
      candidateProfileId: profile.candidateProfileId,
      contactName: 'Jordan Lee',
      companyName: 'Acme Cloud',
      targetRole: 'Backend Engineer',
    });
    const updatedRef = misc.updateReferral(ref.referralId, { status: 'REFERRED' });
    expect(updatedRef.status).toBe('REFERRED');

    misc.createTargetCompany({
      candidateProfileId: profile.candidateProfileId,
      companyName: 'Acme Cloud',
      tier: 'TIER_1',
      maxApplications: 2,
    });
    expect(misc.listTargetCompanies(profile.candidateProfileId)).toHaveLength(1);

    misc.createMarket({
      candidateProfileId: profile.candidateProfileId,
      name: 'Japan Tech Market',
      regionType: 'INTERNATIONAL',
      locations: ['Tokyo'],
      maxPostingAgeDays: 180,
    });
    expect(misc.listMarkets(profile.candidateProfileId)[0]?.maxPostingAgeDays).toBe(180);

    const prep = misc.createPrepItem({
      candidateProfileId: profile.candidateProfileId,
      category: 'System Design',
      topic: 'Distributed locking & idempotency',
    });
    expect(misc.updatePrepItem(prep.prepItemId, { status: 'READY' }).status).toBe('READY');

    // 5. Diagnostics & Lease Release
    dbService.claimApplicationIdentity({
      claimKey: 'lease_test_1',
      candidateProfileId: profile.candidateProfileId,
      jobListingId: 'job_1',
      ownerRunId: 'run_1',
      ttlSeconds: 300,
    });
    const diag = misc.getDiagnostics();
    expect(diag.journalMode.toLowerCase()).toBe('wal');
    expect(diag.tableCounts.accomplishments).toBe(1);
    expect(diag.tableCounts.cover_letters).toBe(1);
    expect(diag.tableCounts.referrals).toBe(1);
    expect(diag.tableCounts.target_companies).toBe(1);
    expect(diag.tableCounts.market_targets).toBe(1);
    expect(diag.tableCounts.interview_prep_items).toBe(1);
    expect(diag.activeLeases.some((l) => l.claimKey === 'lease_test_1')).toBe(true);

    misc.releaseLease('lease_test_1');
    expect(misc.getDiagnostics().activeLeases.some((l) => l.claimKey === 'lease_test_1')).toBe(false);
  });
});
