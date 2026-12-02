import { readdirSync, readFileSync, statSync } from 'fs';
import { join, resolve } from 'path';
import { afterAll, describe, expect, it } from 'vitest';
import { DatabaseService } from '../src/database/database.service';
import { SettingsService } from '../src/settings/settings.service';
import { PersonaRepository } from '../src/persona/repositories/persona.repository';
import { PersonaService } from '../src/persona/services/persona.service';
import { ResumeParserService } from '../src/persona/services/resume-parser.service';
import { RecallRepository } from '../src/recall/repositories/recall.repository';
import { OutreachRepository } from '../src/outreach/repositories/outreach.repository';
import { ScoutRepository } from '../src/scout/repositories/scout.repository';
import { LedgerRepository } from '../src/ledger/repositories/ledger.repository';
import { MiscRepository } from '../src/misc/repositories/misc.repository';
import { cleanupTestDb, createTestDb } from './helpers';

const FORBIDDEN_PII_TERMS = [
  'sumeet',
  'suryawanshi',
  'imsumeet',
  'akshay',
  'borse',
  'amsborse',
  's.l.suryawanshi4',
  'kxds',
  '98052',
  'rsf_sumeet',
  'auburn',
];

function collectFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.git') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectFiles(full));
    } else if (/\.(ts|tsx|js|jsx|html|css|json|md)$/i.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe('Clean Slate Zero-PII & Full Onboarding Lifecycle', () => {
  const backendRoot = resolve(__dirname, '..');
  const repoRoot = resolve(backendRoot, '..');
  let dbService: DatabaseService | null = null;
  let dbPath = '';

  afterAll(() => {
    cleanupTestDb(dbService, dbPath);
  });

  it('has ZERO hardcoded past-user PII or personal credentials across backend/src, frontend/src, docs, agent guides, and README', () => {
    const scanDirs = [
      join(repoRoot, 'backend', 'src'),
      join(repoRoot, 'frontend', 'src'),
      join(repoRoot, 'docs'),
      join(repoRoot, '.agent'),
    ];
    const hits: string[] = [];

    for (const dir of scanDirs) {
      for (const filePath of collectFiles(dir)) {
        const lower = readFileSync(filePath, 'utf8').toLowerCase();
        for (const term of FORBIDDEN_PII_TERMS) {
          if (lower.includes(term)) {
            hits.push(`${filePath} matched "${term}"`);
          }
        }
      }
    }

    for (const rootFile of ['README.md', 'AGENTS.md', 'CLAUDE.md', '.cursorrules']) {
      const lower = readFileSync(join(repoRoot, rootFile), 'utf8').toLowerCase();
      for (const term of FORBIDDEN_PII_TERMS) {
        if (lower.includes(term)) {
          hits.push(`${rootFile} matched "${term}"`);
        }
      }
    }

    expect(hits).toEqual([]);
  });

  it('starts completely empty on fresh SQLite DB and onboards Alex Rivera from uploaded resume', async () => {
    const setup = createTestDb('clean-slate');
    dbService = setup.dbService;
    dbPath = setup.dbPath;

    // Preserve empty env defaults for secrets check
    const origGmail = process.env.GMAIL_USER;
    const origPass = process.env.GMAIL_APP_PASSWORD;
    const origAnth = process.env.ANTHROPIC_API_KEY;
    delete process.env.GMAIL_USER;
    delete process.env.GMAIL_APP_PASSWORD;
    delete process.env.ANTHROPIC_API_KEY;

    try {
      const settingsService = new SettingsService(dbService);
      const masked = settingsService.getMaskedSettings();
      expect(masked.gmail.user).toBe('');
      expect(masked.gmail.appPasswordSet).toBe(false);
      expect(masked.llm.anthropicApiKeySet).toBe(false);
      expect(masked.llm.geminiApiKeySet).toBe(false);
      expect(masked.llm.openaiApiKeySet).toBe(false);

      const personaRepo = new PersonaRepository(dbService);
      const resumeParser = new ResumeParserService();
      const personaService = new PersonaService(personaRepo, resumeParser);
      expect(personaService.getAllProfiles()).toEqual([]);
      expect(personaService.getActiveProfile()).toBeNull();

      const recallRepo = new RecallRepository(dbService);
      expect(recallRepo.findAll()).toEqual([]);

      const outreachRepo = new OutreachRepository(dbService);
      expect(outreachRepo.getSettings().enabled).toBe(false);
      expect(outreachRepo.listProspects()).toEqual([]);

      const ledgerRepo = new LedgerRepository(dbService);
      expect(ledgerRepo.findAllEntries()).toEqual([]);

      const miscRepo = new MiscRepository(dbService);
      expect(miscRepo.listAccomplishments()).toEqual([]);
      expect(miscRepo.listCoverLetters()).toEqual([]);
      expect(miscRepo.listReferrals()).toEqual([]);
      expect(miscRepo.listTargetCompanies()).toEqual([]);
      expect(miscRepo.listMarkets()).toEqual([]);
      expect(miscRepo.listPrepItems()).toEqual([]);

      // Public job boards are seeded (not PII — 333 public ATS boards)
      const scoutRepo = new ScoutRepository(dbService);
      scoutRepo.onModuleInit();
      expect(scoutRepo.findAllBoards().length).toBeGreaterThan(100);

      // Simulate new user onboarding by uploading resume & saving profile for Alex Rivera
      const resumeBuf = Buffer.from(
        'Alex Rivera\nSeattle, WA | alex.rivera@example.com | (415) 555-0199\nhttps://github.com/alexriveradev\n\nSkills\nGo, TypeScript, PostgreSQL, Kubernetes\n',
        'utf8',
      );
      const rawText = await resumeParser.extractTextFromBuffer(resumeBuf, 'alex_resume.txt', 'text/plain');
      const parsed = resumeParser.parseResumeText(rawText);
      expect(parsed.firstName).toBe('Alex');
      expect(parsed.lastName).toBe('Rivera');
      expect(parsed.locationCity).toBe('Seattle');

      const created = personaService.createProfile({
        firstName: parsed.firstName,
        middleName: null,
        lastName: parsed.lastName,
        emailAddress: parsed.emailAddress,
        phoneNumber: parsed.phoneNumber,
        locationCity: parsed.locationCity,
        locationStateOrRegion: parsed.locationStateOrRegion,
        locationCountryCode: 'US',
        linkedInProfileUrl: parsed.linkedInProfileUrl,
        githubProfileUrl: parsed.githubProfileUrl,
        personalWebsiteUrl: parsed.personalWebsiteUrl,
        professionalSummary: 'Backend engineer building distributed systems.',
        targetJobTitles: ['Backend Software Engineer'],
        targetSeniorityLevels: ['mid', 'senior'],
        targetLocations: ['Seattle', 'Remote'],
        minimumAnnualSalaryUsd: 150000,
        isOpenToRemote: true,
        preferredCompanySizes: [],
        targetWorkExperienceTypes: [],
        excludedIndustries: [],
        excludedCompanies: [],
        maximumCommuteDistanceKm: 50,
        onboardingCompleted: true,
      });

      expect(personaService.getAllProfiles()).toHaveLength(1);
      expect(personaService.getActiveProfile()?.firstName).toBe('Alex');
      expect(created.emailAddress).toBe('alex.rivera@example.com');
    } finally {
      if (origGmail !== undefined) process.env.GMAIL_USER = origGmail;
      if (origPass !== undefined) process.env.GMAIL_APP_PASSWORD = origPass;
      if (origAnth !== undefined) process.env.ANTHROPIC_API_KEY = origAnth;
    }
  });
});
