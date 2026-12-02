import { describe, expect, it } from 'vitest';
import { Prospect } from '../src/outreach/models/outreach.models';
import { CandidateOutreachContext } from '../src/outreach/services/candidate-context.service';
import { EmailPersonalizerService } from '../src/outreach/services/email-personalizer.service';

describe('Outreach Personalizer (Candidate-Grounded, Zero Past-User PII)', () => {
  it('generates personalized outreach strictly from the active candidate context', () => {
    const personalizer = new EmailPersonalizerService();
    const candidate: CandidateOutreachContext = {
      profileId: 'prf_alex',
      fullName: 'Alex Rivera',
      firstName: 'Alex',
      email: 'alex.rivera@example.com',
      location: 'Seattle, WA',
      linkedInUrl: 'https://linkedin.com/in/alex-rivera-dev',
      githubUrl: 'https://github.com/alexriveradev',
      portfolioUrl: 'https://alexrivera.dev',
      resumeAbsolutePath: null,
      resumeAttachmentFilename: 'Alex_Rivera_Resume.pdf',
      currentCompany: 'Northstar Cloud',
      currentTitle: 'Backend Engineer',
      professionalSummary: 'Built fault-tolerant Go & Kafka ingestion pipelines.',
      targetRoles: ['Backend Engineer', 'Distributed Systems Engineer'],
      workHighlights: ['Scaled Kafka consumer clusters to 40k RPS at Northstar Cloud.'],
      educationSummary: ['B.S. Computer Science — University of Washington'],
      topSkills: ['Go', 'TypeScript', 'PostgreSQL', 'Kafka', 'Kubernetes'],
      projects: [
        {
          name: 'RaftKV',
          description: 'Distributed consensus key-value store in Go.',
          technologies: ['Go', 'Raft'],
          url: null,
        },
      ],
      githubRepos: [],
      promptProfileText: 'Alex Rivera — Backend Software Engineer',
    };

    const prospect: Prospect = {
      prospectId: 'pros_1',
      name: 'Jordan Lee',
      firstName: 'Jordan',
      email: 'jordan@acme.example',
      title: 'Engineering Manager',
      companyName: 'Acme Systems',
      companyUrl: 'https://acme.example',
      roleHiringFor: 'Backend Engineer',
      locationText: 'Remote',
      techStack: ['Go', 'Kafka', 'Kubernetes'],
      contextSnippet: 'Hiring backend engineers for telemetry ingestion.',
      source: 'HN_HIRING',
      sourceUrl: null,
      matchScore: 92,
      status: 'NEW',
      discoveredAtUtc: new Date().toISOString(),
    };

    const out = personalizer.buildDeterministicEmail(prospect, candidate);
    expect(out.subject).toContain('Alex Rivera');
    expect(out.subject).toContain('Northstar Cloud');
    expect(out.body).toContain('Hi Jordan,');
    expect(out.body).toContain('Acme Systems');
    expect(out.body).toContain('Alex Rivera');
    expect(out.body).toContain('https://github.com/alexriveradev');
    expect(out.body.toLowerCase()).not.toContain('sumeet');
    expect(out.body.toLowerCase()).not.toContain('microsoft');
  });
});
