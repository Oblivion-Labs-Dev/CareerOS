import { describe, expect, it } from 'vitest';
import { ResumeParserService } from '../src/persona/services/resume-parser.service';
import { ResumeFile } from '../src/persona/models/resume-file.model';
import { selectBestResumeForJob } from '../src/pilot/utils/resume-matcher.util';

describe('ResumeParserService & Multi-Resume Matcher', () => {
  const parser = new ResumeParserService();

  it('extracts identity, links, skills, work history, and education cleanly from resume text', () => {
    const sample = `
Alex Rivera
Seattle, WA | alex.rivera@example.com | (415) 555-0199
https://linkedin.com/in/alex-rivera-dev | https://github.com/alexriveradev

Summary
Backend and distributed systems software engineer building low-latency APIs in Go and TypeScript.

Work Experience
Northstar Cloud — Senior Backend Engineer | Jan 2023 - Present
- Built Kafka event pipelines and PostgreSQL read replicas handling 40k RPS.
- Deployed Go microservices to Kubernetes with Terraform and Docker.

Education
University of Washington
B.S. Computer Science, 2020 - 2024, GPA: 3.85

Skills
Go, TypeScript, PostgreSQL, Redis, Kafka, Kubernetes, Docker, AWS
`;

    const draft = parser.parseResumeText(sample);
    expect(draft.firstName).toBe('Alex');
    expect(draft.lastName).toBe('Rivera');
    expect(draft.emailAddress).toBe('alex.rivera@example.com');
    expect(draft.locationCity).toBe('Seattle');
    expect(draft.locationStateOrRegion).toBe('WA');
    expect(draft.linkedInProfileUrl).toBe('https://linkedin.com/in/alex-rivera-dev');
    expect(draft.githubProfileUrl).toBe('https://github.com/alexriveradev');
    expect(draft.skills.map((s) => s.skillName)).toEqual(
      expect.arrayContaining(['TypeScript', 'PostgreSQL', 'Kafka', 'Kubernetes', 'Docker']),
    );
    expect(draft.educationEntries[0]?.institutionName).toContain('University of Washington');
  });

  it('selects the most relevant uploaded resume variant dynamically per JD and computes ATS match', () => {
    const resumes: ResumeFile[] = [
      {
        resumeFileId: 'res_fe',
        candidateProfileId: 'prf_alex',
        label: 'Frontend React UI Resume',
        filePath: '/tmp/frontend.pdf',
        tags: ['frontend', 'react', 'css'],
        extractedText: 'React TypeScript CSS Tailwind accessibility Design Systems Next.js',
        isDefault: true,
        createdAtUtc: new Date(),
      },
      {
        resumeFileId: 'res_be',
        candidateProfileId: 'prf_alex',
        label: 'Backend Systems Resume',
        filePath: '/tmp/backend.pdf',
        tags: ['backend', 'kubernetes', 'distributed-systems'],
        extractedText: 'Go Kafka PostgreSQL Redis Kubernetes Terraform Docker AWS microservices',
        isDefault: false,
        createdAtUtc: new Date(),
      },
    ];

    const selected = selectBestResumeForJob(resumes, {
      jobTitle: 'Backend Distributed Systems Engineer',
      departmentName: 'Infrastructure',
      descriptionText: 'Looking for Go, Kafka, PostgreSQL, Kubernetes, and Redis expertise.',
    });
    expect(selected.resume?.resumeFileId).toBe('res_be');
    expect(selected.reason).toBe('content-matched');

    const ats = parser.computeAtsMatch(
      resumes[1]!.extractedText ?? '',
      'Backend Engineer',
      'Requirements: Go, PostgreSQL, Kubernetes, Kafka, Terraform, Python.',
    );
    expect(ats.matchedTerms).toEqual(expect.arrayContaining(['Go', 'PostgreSQL', 'Kubernetes', 'Kafka', 'Terraform']));
    expect(ats.missingTerms).toContain('Python');
    expect(ats.score).toBeGreaterThan(75);
  });
});
