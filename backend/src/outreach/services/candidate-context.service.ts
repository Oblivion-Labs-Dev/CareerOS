import { Injectable, Logger } from '@nestjs/common';
import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { PersonaService } from '../../persona/services/persona.service';

export interface GitHubRepoSummary {
  name: string;
  description: string | null;
  language: string | null;
  htmlUrl: string;
  homepage: string | null;
  stars: number;
}

export interface CandidateOutreachContext {
  profileId: string;
  fullName: string;
  firstName: string;
  email: string;
  location: string;
  linkedInUrl: string;
  githubUrl: string;
  portfolioUrl: string;
  resumeAbsolutePath: string | null;
  professionalSummary: string;
  targetRoles: string[];
  workHighlights: string[];
  educationSummary: string[];
  topSkills: string[];
  projects: Array<{
    name: string;
    description: string;
    technologies: string[];
    url: string | null;
  }>;
  githubRepos: GitHubRepoSummary[];
  promptProfileText: string;
}

const GITHUB_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class CandidateContextService {
  private readonly logger = new Logger(CandidateContextService.name);
  private cachedGithubRepos: GitHubRepoSummary[] = [];
  private githubFetchedAt = 0;

  constructor(private readonly personaService: PersonaService) {}

  async getContext(): Promise<CandidateOutreachContext> {
    const profile = this.personaService.getAllProfiles()[0];
    if (!profile) {
      throw new Error('No CandidateProfile found in PersonaService');
    }

    const work = this.personaService.getWorkExperiences(profile.candidateProfileId);
    const edu = this.personaService.getEducationEntries(profile.candidateProfileId);
    const skills = this.personaService.getSkillEntries(profile.candidateProfileId);
    const projects = this.personaService.getProjectEntries(profile.candidateProfileId);
    const resumes = this.personaService.getResumeFiles(profile.candidateProfileId);

    const linkedInUrl = profile.linkedInProfileUrl ?? 'https://linkedin.com/in/sumeetsuryawanshi';
    const githubUrl = profile.githubProfileUrl ?? 'https://github.com/IMSUMEET';
    const portfolioUrl = profile.personalWebsiteUrl ?? 'https://imsumeet.github.io/Portfolio';

    const githubRepos = await this.fetchPublicGithubRepos(githubUrl);

    const primaryResume = resumes.find((r) => r.isDefault) ?? resumes[0] ?? null;
    const resumeAbsolutePath = primaryResume ? this.resolveResumePath(primaryResume.filePath) : null;

    const workHighlights = work.flatMap((w) =>
      w.responsibilitiesAndAchievements.map((a) => `${w.companyName} (${w.jobTitle}): ${a}`),
    );
    const educationSummary = edu.map(
      (e) => `${e.degreeTitle} in ${e.fieldOfStudy} — ${e.institutionName} (${e.graduationYear ?? ''})`,
    );
    const topSkills = skills.map((s) => s.skillName);

    const projectSummaries = projects.map((p) => ({
      name: p.projectName,
      description: p.projectDescription,
      technologies: p.technologiesUsed,
      url: p.projectUrl ?? p.repositoryUrl ?? null,
    }));

    const lines: string[] = [
      `Name: ${profile.firstName} ${profile.lastName}`,
      `Email: ${profile.emailAddress}`,
      `Location: ${[profile.locationCity, profile.locationStateOrRegion, profile.locationCountryCode].filter(Boolean).join(', ')}`,
      `Target Roles: ${profile.targetJobTitles.join(', ')}`,
      `Summary: ${profile.professionalSummary ?? ''}`,
      `Links: Portfolio=${portfolioUrl} | GitHub=${githubUrl} | LinkedIn=${linkedInUrl}`,
      `Education: ${educationSummary.join(' | ')}`,
      `Skills: ${topSkills.join(', ')}`,
      `Experience Highlights:`,
      ...workHighlights.map((h) => `  - ${h}`),
      `Projects:`,
      ...projectSummaries.map(
        (p) => `  - ${p.name} [${p.technologies.join(', ')}]: ${p.description}${p.url ? ` (${p.url})` : ''}`,
      ),
    ];

    if (githubRepos.length > 0) {
      lines.push(`Public GitHub Repositories:`);
      for (const r of githubRepos.slice(0, 6)) {
        lines.push(
          `  - ${r.name}${r.language ? ` (${r.language})` : ''}: ${r.description ?? 'No description'} — ${r.htmlUrl}`,
        );
      }
    }

    return {
      profileId: profile.candidateProfileId,
      fullName: `${profile.firstName} ${profile.lastName}`.trim(),
      firstName: profile.firstName.split(' ')[0] ?? profile.firstName,
      email: profile.emailAddress,
      location: [profile.locationCity, profile.locationStateOrRegion].filter(Boolean).join(', '),
      linkedInUrl,
      githubUrl,
      portfolioUrl,
      resumeAbsolutePath,
      professionalSummary: profile.professionalSummary ?? '',
      targetRoles: profile.targetJobTitles,
      workHighlights,
      educationSummary,
      topSkills,
      projects: projectSummaries,
      githubRepos,
      promptProfileText: lines.join('\n'),
    };
  }

  private resolveResumePath(relPath: string): string | null {
    const candidates = [
      resolve(relPath),
      join(process.cwd(), relPath),
      join(process.cwd(), '..', relPath),
    ];
    for (const c of candidates) {
      if (existsSync(c)) return c;
    }
    return null;
  }

  private async fetchPublicGithubRepos(githubUrl: string): Promise<GitHubRepoSummary[]> {
    if (Date.now() - this.githubFetchedAt < GITHUB_CACHE_TTL_MS && this.cachedGithubRepos.length > 0) {
      return this.cachedGithubRepos;
    }

    const username = githubUrl.replace(/\/+$/, '').split('/').pop() ?? 'IMSUMEET';
    try {
      const res = await fetch(
        `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=10`,
        {
          signal: AbortSignal.timeout(6000),
          headers: {
            'User-Agent': 'Lunova-Outreach/0.1',
            Accept: 'application/vnd.github+json',
          },
        },
      );
      if (!res.ok) return this.cachedGithubRepos;
      const raw = (await res.json()) as Array<{
        name?: string;
        description?: string | null;
        language?: string | null;
        html_url?: string;
        homepage?: string | null;
        stargazers_count?: number;
        fork?: boolean;
      }>;
      this.cachedGithubRepos = raw
        .filter((r) => !r.fork && r.name && r.html_url)
        .slice(0, 8)
        .map((r) => ({
          name: r.name!,
          description: r.description ?? null,
          language: r.language ?? null,
          htmlUrl: r.html_url!,
          homepage: r.homepage ?? null,
          stars: r.stargazers_count ?? 0,
        }));
      this.githubFetchedAt = Date.now();
      return this.cachedGithubRepos;
    } catch (err) {
      this.logger.debug(`GitHub repo fetch skipped: ${(err as Error).message}`);
      return [];
    }
  }
}
