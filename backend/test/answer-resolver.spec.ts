import { afterAll, describe, expect, it } from 'vitest';
import { DatabaseService } from '../src/database/database.service';
import { RecallAnswerScope } from '../src/recall/enums/recall.enums';
import { RecallRepository } from '../src/recall/repositories/recall.repository';
import {
  AnswerResolverService,
  haveDistinctSubjects,
  matchDemographicOption,
} from '../src/recall/services/answer-resolver.service';
import { buildTestProfile, cleanupTestDb, createTestDb } from './helpers';

describe('AnswerResolverService (Evidence-Grounded & Demographic Safety)', () => {
  let dbService: DatabaseService | null = null;
  let dbPath = '';

  afterAll(() => {
    cleanupTestDb(dbService, dbPath);
  });

  it('guards against cross-technology answer bleeding with haveDistinctSubjects', () => {
    expect(haveDistinctSubjects('How many years of React experience do you have?', 'Years of Python experience')).toBe(true);
    expect(haveDistinctSubjects('Describe your Kubernetes architecture', 'Experience with Kubernetes')).toBe(false);
    expect(haveDistinctSubjects('Why do you want to work here?', 'Tell us about yourself')).toBe(false);
  });

  it('never fabricates or over-narrows demographic self-identification options', () => {
    const raceOpts = [
      'American Indian or Alaska Native',
      'Asian',
      'South Asian',
      'East Asian',
      'Black or African American',
      'White',
      'Prefer not to answer',
    ];

    // Unset demographics -> safe decline option (never picks a race/gender on user's behalf)
    expect(matchDemographicOption(undefined, raceOpts, 'race')).toBe('Prefer not to answer');
    expect(matchDemographicOption('', ['Male', 'Female'], 'gender')).toBeNull();

    // Indian must NEVER match "American Indian or Alaska Native"
    expect(
      matchDemographicOption('Indian', ['American Indian or Alaska Native', 'White', 'Prefer not to answer'], 'race'),
    ).toBe('Prefer not to answer');

    // Broad "Asian" matches general Asian rather than collapsing into narrow subgroup
    expect(
      matchDemographicOption('Asian', ['South Asian', 'East Asian', 'Prefer not to answer'], 'race'),
    ).toBe('Prefer not to answer');
    expect(matchDemographicOption('Asian', raceOpts, 'race')).toBe('Asian');
  });

  it('resolves facts purely from candidate profile & SQLite recall library without leaking cross-subject answers', () => {
    const setup = createTestDb('recall');
    dbService = setup.dbService;
    dbPath = setup.dbPath;

    const recallRepo = new RecallRepository(dbService);
    const resolver = new AnswerResolverService(recallRepo);
    const profile = buildTestProfile();

    recallRepo.saveAnswer({
      recallAnswerId: 'rc_react',
      candidateProfileId: profile.candidateProfileId,
      questionLabel: 'React experience',
      answerText: '3 years building accessible React UIs.',
      scope: RecallAnswerScope.Standing,
      companyName: null,
      provenance: 'USER_SAVED',
      useCount: 0,
      createdAtUtc: new Date(),
      lastUsedAtUtc: null,
    });

    const emailRes = resolver.resolve({
      fieldLabel: 'Email Address',
      fieldType: 'email',
      fieldId: 'email',
      required: true,
      companyName: 'Stripe',
      profile,
    });
    expect(emailRes.value).toBe('alex.rivera@example.com');
    expect(emailRes.confidence).toBe('high');

    const sponsorRes = resolver.resolve({
      fieldLabel: 'Will you now or in the future require sponsorship for employment visa status?',
      fieldType: 'select',
      fieldId: 'sponsor',
      required: true,
      companyName: 'Stripe',
      profile,
    });
    expect(sponsorRes.value).toBe('No');

    // Same question subject resolves, distinct tech subject does NOT bleed
    const reactRes = resolver.resolve({
      fieldLabel: 'React experience years',
      fieldType: 'text',
      fieldId: 'q_react',
      required: false,
      companyName: 'Stripe',
      profile,
    });
    expect(reactRes.value).toBe('3 years building accessible React UIs.');

    const pythonRes = resolver.resolve({
      fieldLabel: 'Python experience years',
      fieldType: 'text',
      fieldId: 'q_python',
      required: false,
      companyName: 'Stripe',
      profile,
    });
    expect(pythonRes.value).toBeNull();
  });
});
