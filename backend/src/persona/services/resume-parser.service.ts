import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { ProficiencyLevel } from '../enums/proficiency-level.enum';
import { WorkExperienceType } from '../enums/work-experience-type.enum';

export interface ParsedResumeWorkExperience {
  companyName: string;
  jobTitle: string;
  workExperienceType: WorkExperienceType;
  startDateMonthYear: string;
  endDateMonthYear: string | null;
  isCurrent: boolean;
  locationCity: string;
  locationCountryCode: string;
  isRemote: boolean;
  responsibilitiesAndAchievements: string[];
}

export interface ParsedResumeEducation {
  institutionName: string;
  degreeTitle: string;
  fieldOfStudy: string;
  startYear: number;
  graduationYear: number;
  gpaScore: number | null;
  relevantCoursework: string[];
}

export interface ParsedResumeSkill {
  skillName: string;
  skillCategory: string;
  proficiencyLevel: ProficiencyLevel;
}

export interface ParsedResumeProject {
  projectName: string;
  projectDescription: string;
  technologiesUsed: string[];
  projectUrl: string | null;
  repositoryUrl: string | null;
  startDateMonthYear: string;
  endDateMonthYear: string | null;
  isCurrent: boolean;
}

export interface ParsedResumeDraft {
  rawText: string;
  firstName: string;
  lastName: string;
  emailAddress: string;
  phoneNumber: string | null;
  locationCity: string | null;
  locationStateOrRegion: string | null;
  locationCountryCode: string;
  linkedInProfileUrl: string | null;
  githubProfileUrl: string | null;
  personalWebsiteUrl: string | null;
  professionalSummary: string | null;
  targetJobTitles: string[];
  workExperiences: ParsedResumeWorkExperience[];
  educationEntries: ParsedResumeEducation[];
  skills: ParsedResumeSkill[];
  projects: ParsedResumeProject[];
}

export interface ResumeAtsMatchResult {
  score: number;
  matchedTerms: string[];
  missingTerms: string[];
  totalRequiredTerms: number;
}

const KNOWN_TECH_SKILLS: Array<[RegExp, string, string]> = [
  [/\btypescript\b/i, 'TypeScript', 'Languages'],
  [/\bjavascript\b/i, 'JavaScript', 'Languages'],
  [/\bpython\b/i, 'Python', 'Languages'],
  [/\bjava\b/i, 'Java', 'Languages'],
  [/\bgolang\b|\bgo\b/i, 'Go', 'Languages'],
  [/\brust\b/i, 'Rust', 'Languages'],
  [/\bc\+\+/i, 'C++', 'Languages'],
  [/\bc#\b|\b\.net\b/i, 'C# / .NET', 'Languages'],
  [/\bsql\b/i, 'SQL', 'Databases'],
  [/\breact\b/i, 'React', 'Frontend'],
  [/\bnext\.?js\b/i, 'Next.js', 'Frontend'],
  [/\bnode\.?js\b/i, 'Node.js', 'Backend'],
  [/\bnestjs\b/i, 'NestJS', 'Backend'],
  [/\bfastapi\b/i, 'FastAPI', 'Backend'],
  [/\bdjango\b/i, 'Django', 'Backend'],
  [/\bspring boot\b|\bspring\b/i, 'Spring Boot', 'Backend'],
  [/\bpostgresql\b|\bpostgres\b/i, 'PostgreSQL', 'Databases'],
  [/\bmongodb\b/i, 'MongoDB', 'Databases'],
  [/\bredis\b/i, 'Redis', 'Databases'],
  [/\bkafka\b/i, 'Kafka', 'Distributed Systems'],
  [/\bdocker\b/i, 'Docker', 'Cloud & Infra'],
  [/\bkubernetes\b|\bk8s\b/i, 'Kubernetes', 'Cloud & Infra'],
  [/\bterraform\b/i, 'Terraform', 'Cloud & Infra'],
  [/\baws\b|\bamazon web services\b/i, 'AWS', 'Cloud & Infra'],
  [/\bazure\b/i, 'Azure', 'Cloud & Infra'],
  [/\bgcp\b|\bgoogle cloud\b/i, 'GCP', 'Cloud & Infra'],
  [/\bgraphql\b/i, 'GraphQL', 'Backend'],
  [/\bpytorch\b/i, 'PyTorch', 'AI & ML'],
  [/\btensorflow\b/i, 'TensorFlow', 'AI & ML'],
  [/\bplaywright\b/i, 'Playwright', 'Testing & Automation'],
  [/\bgit\b/i, 'Git', 'Tools'],
  [/\bci\/cd\b|\bgithub actions\b/i, 'CI/CD', 'Cloud & Infra'],
];

const STOP_WORDS = new Set([
  'with', 'that', 'this', 'from', 'have', 'will', 'your', 'team', 'work', 'experience',
  'years', 'year', 'using', 'build', 'building', 'design', 'engineering', 'software',
  'engineer', 'systems', 'services', 'ability', 'strong', 'skills', 'about', 'role',
  'their', 'they', 'them', 'into', 'across', 'such', 'other', 'more', 'than', 'also',
  'must', 'preferred', 'required', 'requirements', 'qualifications', 'responsibilities',
  'including', 'working', 'within', 'through', 'well', 'both', 'each', 'make', 'help',
  'what', 'when', 'where', 'which', 'while', 'were', 'been', 'being', 'should', 'would',
]);

@Injectable()
export class ResumeParserService {
  private readonly logger = new Logger(ResumeParserService.name);

  async extractTextFromBuffer(buffer: Buffer, originalName: string, mimeType?: string): Promise<string> {
    const ext = originalName.toLowerCase().split('.').pop() ?? '';
    const isPdf = ext === 'pdf' || mimeType === 'application/pdf';
    const isDocx =
      ext === 'docx' ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const isTxt = ext === 'txt' || ext === 'md' || mimeType?.startsWith('text/');

    if (isPdf) {
      const parser = new PDFParse({ data: buffer });
      try {
        const res = await parser.getText();
        return (res.text ?? '').trim();
      } finally {
        await parser.destroy().catch(() => {});
      }
    }

    if (isDocx) {
      const res = await mammoth.extractRawText({ buffer });
      return (res.value ?? '').trim();
    }

    if (isTxt) {
      return buffer.toString('utf8').trim();
    }

    throw new BadRequestException('Unsupported resume format. Please upload a PDF, DOCX, or TXT file.');
  }

  parseResumeText(rawText: string): ParsedResumeDraft {
    const text = rawText.replace(/\r\n/g, '\n').replace(/\t/g, ' ').trim();
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);

    // 1. Contact info extraction
    const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    const emailAddress = emailMatch ? emailMatch[0] : '';

    const phoneMatch = text.match(/(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\d{3})[-.\s]?\d{3}[-.\s]?\d{4}/);
    const phoneNumber = phoneMatch ? phoneMatch[0].trim() : null;

    const linkedInMatch = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9_-]+/i);
    const linkedInProfileUrl = linkedInMatch
      ? (linkedInMatch[0].startsWith('http') ? linkedInMatch[0] : `https://${linkedInMatch[0]}`)
      : null;

    const githubMatch = text.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[a-zA-Z0-9_-]+/i);
    const githubProfileUrl = githubMatch
      ? (githubMatch[0].startsWith('http') ? githubMatch[0] : `https://${githubMatch[0]}`)
      : null;

    const urlMatches = text.match(/https?:\/\/[^\s|,)>\]]+/gi) ?? [];
    const personalWebsiteUrl =
      urlMatches.find((u) => !/linkedin\.com|github\.com/i.test(u)) ?? null;

    // Name heuristic: first non-empty line without @ or http that looks like 2-4 name tokens
    let firstName = '';
    let lastName = '';
    for (const line of lines.slice(0, 6)) {
      if (/@|http|linkedin|github|\d{3}[-.\s]\d{4}/i.test(line)) continue;
      const cleaned = line.replace(/[|•·,].*$/, '').trim();
      const words = cleaned.split(/\s+/).filter((w) => /^[A-Za-z.'-]+$/.test(w));
      if (words.length >= 2 && words.length <= 4) {
        firstName = words.slice(0, -1).join(' ');
        lastName = words[words.length - 1]!;
        break;
      }
    }

    // Location heuristic (City, ST) scanned per line/segment so header names never bleed into city
    let locationCity: string | null = null;
    let locationStateOrRegion: string | null = null;
    for (const line of lines.slice(0, 8)) {
      for (const segment of line.split(/[|•·]/)) {
        const cityStateMatch = segment.trim().match(/\b([A-Z][a-zA-Z. ]{1,25}),\s*([A-Z]{2})\b/);
        if (cityStateMatch) {
          locationCity = cityStateMatch[1]!.trim();
          locationStateOrRegion = cityStateMatch[2]!.trim();
          break;
        }
      }
      if (locationCity) break;
    }

    // 2. Section splitting
    const sections = this.splitSections(lines);
    const professionalSummary = sections.summary ? sections.summary.join(' ').slice(0, 800) : null;
    const workExperiences = this.parseExperienceLines(sections.experience ?? []);
    const educationEntries = this.parseEducationLines(sections.education ?? []);
    const projects = this.parseProjectLines(sections.projects ?? []);

    // 3. Skills extraction (from skills section + whole-text tech match)
    const skillsMap = new Map<string, ParsedResumeSkill>();
    for (const [re, name, category] of KNOWN_TECH_SKILLS) {
      if (re.test(text)) {
        skillsMap.set(name.toLowerCase(), {
          skillName: name,
          skillCategory: category,
          proficiencyLevel: ProficiencyLevel.Advanced,
        });
      }
    }
    for (const line of sections.skills ?? []) {
      const cleaned = line.replace(/^[^:]+:\s*/, '');
      for (const item of cleaned.split(/[,|•·/]+/)) {
        const token = item.trim();
        if (token.length >= 2 && token.length <= 32 && !skillsMap.has(token.toLowerCase())) {
          skillsMap.set(token.toLowerCase(), {
            skillName: token,
            skillCategory: 'Skills',
            proficiencyLevel: ProficiencyLevel.Intermediate,
          });
        }
      }
    }

    // Target job titles inferred from most recent roles or default generic engineering
    const targetJobTitles: string[] = [];
    for (const w of workExperiences) {
      if (w.jobTitle && !targetJobTitles.includes(w.jobTitle)) {
        targetJobTitles.push(w.jobTitle);
      }
      if (targetJobTitles.length >= 3) break;
    }

    return {
      rawText: text,
      firstName,
      lastName,
      emailAddress,
      phoneNumber,
      locationCity,
      locationStateOrRegion,
      locationCountryCode: 'US',
      linkedInProfileUrl,
      githubProfileUrl,
      personalWebsiteUrl,
      professionalSummary,
      targetJobTitles,
      workExperiences,
      educationEntries,
      skills: Array.from(skillsMap.values()).slice(0, 35),
      projects,
    };
  }

  /**
   * Deterministic ATS keyword/evidence match between uploaded resume text and a job description.
   * Never invents claims — only measures evidence present in the resume.
   */
  computeAtsMatch(resumeText: string, jobTitle: string, descriptionText: string): ResumeAtsMatchResult {
    const resumeLower = (resumeText ?? '').toLowerCase();
    const jobText = `${jobTitle}\n${descriptionText}`.toLowerCase();

    const matched: string[] = [];
    const missing: string[] = [];

    // 1. Check known technical terms mentioned in the JD
    for (const [re, label] of KNOWN_TECH_SKILLS) {
      if (re.test(jobText)) {
        if (re.test(resumeLower)) matched.push(label);
        else missing.push(label);
      }
    }

    // 2. Fallback to significant JD vocabulary if few known tech terms matched
    if (matched.length + missing.length < 5) {
      const freq = new Map<string, number>();
      for (const tok of jobText.match(/[a-z][a-z0-9+#.-]{2,}/g) ?? []) {
        if (STOP_WORDS.has(tok) || tok.length < 4) continue;
        freq.set(tok, (freq.get(tok) ?? 0) + 1);
      }
      const topTokens = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([t]) => t);

      for (const tok of topTokens) {
        if (matched.some((m) => m.toLowerCase() === tok) || missing.some((m) => m.toLowerCase() === tok)) {
          continue;
        }
        if (resumeLower.includes(tok)) matched.push(tok);
        else missing.push(tok);
      }
    }

    const total = matched.length + missing.length;
    const score = total > 0 ? Math.round((matched.length / total) * 100) : 50;

    return {
      score,
      matchedTerms: matched.slice(0, 20),
      missingTerms: missing.slice(0, 12),
      totalRequiredTerms: total,
    };
  }

  private splitSections(lines: string[]): Record<string, string[]> {
    const sections: Record<string, string[]> = {};
    let current = 'header';

    const headerMap: Array<[RegExp, string]> = [
      [/^(?:summary|professional summary|about|objective|profile)\b/i, 'summary'],
      [/^(?:work\s+experience|experience|professional\s+experience|employment)\b/i, 'experience'],
      [/^(?:education|academic\s+background)\b/i, 'education'],
      [/^(?:technical\s+skills|skills|core\s+competencies|technologies)\b/i, 'skills'],
      [/^(?:projects|selected\s+projects|key\s+projects)\b/i, 'projects'],
      [/^(?:certifications?|licenses?)\b/i, 'certifications'],
    ];

    for (const line of lines) {
      const normalized = line.replace(/[:\-_]+$/, '').trim();
      let switched = false;
      if (normalized.length <= 45) {
        for (const [re, key] of headerMap) {
          if (re.test(normalized)) {
            current = key;
            switched = true;
            break;
          }
        }
      }
      if (!switched) {
        if (!sections[current]) sections[current] = [];
        sections[current]!.push(line);
      }
    }
    return sections;
  }

  private parseExperienceLines(lines: string[]): ParsedResumeWorkExperience[] {
    const results: ParsedResumeWorkExperience[] = [];
    let current: ParsedResumeWorkExperience | null = null;
    const dateRangeRe = /((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{4}-\d{2}|\d{4})\s*[-–—to]+\s*(Present|Current|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{4}-\d{2}|\d{4})/i;

    for (const line of lines) {
      const isBullet = /^[•\-–*▪◦]/.test(line);
      const dateMatch = !isBullet ? line.match(dateRangeRe) : null;

      if (dateMatch || (!isBullet && line.includes('—') && line.length < 110)) {
        if (current) results.push(current);
        const stripped = dateMatch ? line.replace(dateMatch[0], '').trim() : line;
        const parts = stripped.split(/\s*(?:\||—|–|-|@| at )\s*/).filter(Boolean);
        const jobTitle = parts[0] ?? 'Software Engineer';
        const companyName = parts[1] ?? 'Company';
        const endStr = dateMatch?.[2] ?? 'Present';
        const isCurrent = /present|current/i.test(endStr);

        current = {
          companyName: companyName.slice(0, 80),
          jobTitle: jobTitle.slice(0, 80),
          workExperienceType: /intern/i.test(jobTitle)
            ? WorkExperienceType.Internship
            : /contract|freelance/i.test(jobTitle)
              ? WorkExperienceType.Contract
              : WorkExperienceType.FullTime,
          startDateMonthYear: this.normalizeMonthYear(dateMatch?.[1] ?? '') || '2024-01',
          endDateMonthYear: isCurrent ? null : this.normalizeMonthYear(endStr),
          isCurrent,
          locationCity: '',
          locationCountryCode: 'US',
          isRemote: /remote/i.test(line),
          responsibilitiesAndAchievements: [],
        };
      } else if (current) {
        const cleanBullet = line.replace(/^[•\-–*▪◦]\s*/, '').trim();
        if (cleanBullet.length > 10 && current.responsibilitiesAndAchievements.length < 6) {
          current.responsibilitiesAndAchievements.push(cleanBullet);
        }
      }
    }
    if (current) results.push(current);
    return results.slice(0, 8);
  }

  private parseEducationLines(lines: string[]): ParsedResumeEducation[] {
    const results: ParsedResumeEducation[] = [];
    const degreeRe = /\b(B\.?S\.?|M\.?S\.?|B\.?Tech|M\.?Tech|Ph\.?D\.?|Bachelor|Master|Associate)[^,\n|]*/i;
    const yearRe = /\b(19\d{2}|20\d{2})\b/g;
    const gpaRe = /GPA[:\s]*(\d\.\d{1,2})/i;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const nextLine = lines[i + 1] ?? '';
      const combined = `${line} ${nextLine}`;
      if (/\b(University|Institute|College|School|Polytechnic)\b/i.test(line)) {
        const years = combined.match(yearRe)?.map(Number) ?? [];
        const degreeMatch = combined.match(degreeRe);
        const gpaMatch = combined.match(gpaRe);
        const gradYear = years.length ? Math.max(...years) : new Date().getFullYear();
        const startYear = years.length > 1 ? Math.min(...years) : gradYear - 4;
        results.push({
          institutionName: line.replace(/\b(19\d{2}|20\d{2}).*$/, '').replace(/[|•·]+$/, '').trim(),
          degreeTitle: degreeMatch ? degreeMatch[0].trim() : 'Bachelor of Science',
          fieldOfStudy: 'Computer Science',
          startYear,
          graduationYear: gradYear,
          gpaScore: gpaMatch ? parseFloat(gpaMatch[1]!) : null,
          relevantCoursework: [],
        });
      }
    }
    return results.slice(0, 4);
  }

  private parseProjectLines(lines: string[]): ParsedResumeProject[] {
    const results: ParsedResumeProject[] = [];
    let current: ParsedResumeProject | null = null;
    for (const line of lines) {
      const isBullet = /^[•\-–*▪◦]/.test(line);
      if (!isBullet && line.length < 90) {
        if (current) results.push(current);
        const [namePart] = line.split(/\s*(?:\||—|–)\s*/);
        const urlMatch = line.match(/https?:\/\/[^\s)]+/);
        current = {
          projectName: (namePart ?? line).trim().slice(0, 80),
          projectDescription: '',
          technologiesUsed: [],
          projectUrl: urlMatch && !urlMatch[0].includes('github.com') ? urlMatch[0] : null,
          repositoryUrl: urlMatch && urlMatch[0].includes('github.com') ? urlMatch[0] : null,
          startDateMonthYear: '2024-01',
          endDateMonthYear: null,
          isCurrent: false,
        };
      } else if (current) {
        const clean = line.replace(/^[•\-–*▪◦]\s*/, '').trim();
        current.projectDescription = current.projectDescription
          ? `${current.projectDescription} ${clean}`.slice(0, 400)
          : clean.slice(0, 400);
        for (const [re, label] of KNOWN_TECH_SKILLS) {
          if (re.test(clean) && !current.technologiesUsed.includes(label)) {
            current.technologiesUsed.push(label);
          }
        }
      }
    }
    if (current) results.push(current);
    return results.slice(0, 6);
  }

  private normalizeMonthYear(raw: string): string {
    const s = raw.trim();
    if (/^\d{4}-\d{2}$/.test(s)) return s;
    if (/^\d{4}$/.test(s)) return `${s}-01`;
    const months: Record<string, string> = {
      jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
      jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
    };
    const m = s.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{4})$/);
    if (m) {
      const mm = months[m[1]!.toLowerCase()] ?? '01';
      return `${m[2]}-${mm}`;
    }
    return '';
  }
}
