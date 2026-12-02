import { describe, expect, it } from 'vitest';
import {
  classifyRoleFamily,
  detectTitleSeniorityLevel,
  scoreRoleShape,
} from '../src/compass/utils/role-shape-scorer.util';
import { checkSeniority, scoreSeniority } from '../src/compass/utils/seniority-filter.util';
import { isBlocklistedCompany } from '../src/pilot/config/blocklist.config';
import { buildTestProfile } from './helpers';

describe('Role-Shape Scorer & User-Driven Seniority/Exclusions', () => {
  it('classifies role families and seniority levels accurately', () => {
    expect(classifyRoleFamily('Senior Backend Software Engineer', 'Build microservices in Go and Kafka')).toBe('backend');
    expect(classifyRoleFamily('Machine Learning Engineer', 'PyTorch LLM inference pipelines')).toBe('ml');
    expect(classifyRoleFamily('Staff Site Reliability Engineer', 'SLO observability and Kubernetes')).toBe('sre');

    expect(detectTitleSeniorityLevel('Software Engineer Intern')).toBe('intern');
    expect(detectTitleSeniorityLevel('Senior Backend Engineer')).toBe('senior');
    expect(detectTitleSeniorityLevel('Staff Platform Engineer')).toBe('staff');
    expect(detectTitleSeniorityLevel('Engineering Manager')).toBe('manager');
  });

  it('awards high roleAffinityScore and skillCoverageScore for matching backend roles', () => {
    const profile = buildTestProfile({
      targetJobTitles: ['Backend Software Engineer'],
    });
    const breakdown = scoreRoleShape({
      jobTitle: 'Backend Software Engineer',
      descriptionText:
        'Design distributed systems microservices using Go, TypeScript, PostgreSQL, Redis, Docker, and Kubernetes.',
      profile,
      candidateSkills: ['Go', 'TypeScript', 'PostgreSQL', 'Kubernetes'],
      candidateCorpus: 'Distributed systems microservices Go TypeScript PostgreSQL Kubernetes',
    });

    expect(breakdown.roleFamily).toBe('backend');
    expect(breakdown.roleAffinityScore).toBe(30);
    expect(breakdown.skillCoverageScore).toBeGreaterThanOrEqual(15);
    expect(breakdown.matchedSkills).toContain('typescript');
    expect(breakdown.missingSkills).toContain('redis');
  });

  it('respects user-configured targetSeniorityLevels rather than hardcoding seniority bans', () => {
    const seniorUser = buildTestProfile({ targetSeniorityLevels: ['senior', 'staff'] });
    expect(checkSeniority('Senior Backend Engineer', seniorUser).passes).toBe(true);
    expect(checkSeniority('Staff Platform Engineer', seniorUser).passes).toBe(true);
    expect(checkSeniority('Software Engineer Intern', seniorUser).passes).toBe(false);
    expect(scoreSeniority('Senior Backend Engineer', ['Senior Backend Engineer'], seniorUser)).toBe(15);

    const entryUser = buildTestProfile({ targetSeniorityLevels: ['intern', 'entry'] });
    expect(checkSeniority('Junior Software Engineer', entryUser).passes).toBe(true);
    expect(checkSeniority('Staff Platform Engineer', entryUser).passes).toBe(false);
  });

  it('respects user-configured excludedCompanies with zero hardcoded MAANG bans', () => {
    const cleanProfile = buildTestProfile({ excludedCompanies: [] });
    expect(isBlocklistedCompany('Meta', cleanProfile)).toBe(false);
    expect(isBlocklistedCompany('Google', cleanProfile)).toBe(false);
    expect(isBlocklistedCompany('Microsoft', cleanProfile)).toBe(false);

    const customExcluded = buildTestProfile({ excludedCompanies: ['Acme Corp', 'Umbrella'] });
    expect(isBlocklistedCompany('Acme Corp', customExcluded)).toBe(true);
    expect(isBlocklistedCompany('Umbrella Labs', customExcluded)).toBe(true);
    expect(isBlocklistedCompany('Stripe', customExcluded)).toBe(false);
  });
});
