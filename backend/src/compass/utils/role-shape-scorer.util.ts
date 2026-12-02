import { CandidateProfile, SeniorityLevel } from '../../persona/models/candidate-profile.model';

export type RoleFamily =
  | 'product'
  | 'program'
  | 'design'
  | 'analytics'
  | 'frontend'
  | 'mobile'
  | 'backend'
  | 'platform'
  | 'infrastructure'
  | 'sre'
  | 'data'
  | 'ml'
  | 'security'
  | 'fullstack'
  | 'general_swe';

const ROLE_FAMILIES: Array<{
  family: Exclude<RoleFamily, 'general_swe'>;
  titleCues: RegExp[];
  bodyCues: RegExp[];
}> = [
  {
    family: 'product',
    titleCues: [/product manager/i, /product owner/i, /head of product/i, /product lead/i, /\bapm\b/i],
    bodyCues: [/roadmap/i, /product strategy/i, /\bprds?\b/i, /customer discovery/i, /go.to.market/i],
  },
  {
    family: 'program',
    titleCues: [/program manager/i, /\btpm\b/i, /project manager/i, /delivery manager/i, /scrum master/i],
    bodyCues: [/cross.functional/i, /program management/i, /milestones/i, /stakeholders/i, /release planning/i],
  },
  {
    family: 'design',
    titleCues: [/designer/i, /\bux\b/i, /user research/i, /ux research/i],
    bodyCues: [/figma/i, /prototyp/i, /usability/i, /interaction design/i, /design system/i],
  },
  {
    family: 'analytics',
    titleCues: [/data analyst/i, /business analyst/i, /\bbi\b/i, /business intelligence/i, /product analyst/i],
    bodyCues: [/tableau/i, /looker/i, /power bi/i, /dashboards/i, /a\/b test/i],
  },
  {
    family: 'frontend',
    titleCues: [/front.?end/i, /\bui engineer\b/i, /web developer/i, /javascript engineer/i],
    bodyCues: [/react/i, /typescript/i, /css/i, /single.page/i, /accessibility/i],
  },
  {
    family: 'mobile',
    titleCues: [/android/i, /\bios\b/i, /mobile engineer/i, /react native/i, /flutter/i],
    bodyCues: [/jetpack compose/i, /swiftui/i, /app store/i, /play store/i, /mobile app/i],
  },
  {
    family: 'backend',
    titleCues: [/back.?end/i, /server.side/i, /\bapi engineer/i, /systems software/i],
    bodyCues: [/microservice/i, /\brest\b/i, /grpc/i, /database/i, /distributed systems/i],
  },
  {
    family: 'platform',
    titleCues: [/platform/i, /developer experience/i, /\bdevex\b/i, /tooling/i, /developer productivity/i],
    bodyCues: [/internal platform/i, /developer platform/i, /ci\/cd/i, /build system/i, /golden path/i],
  },
  {
    family: 'infrastructure',
    titleCues: [/infrastructure/i, /\bcloud engineer/i, /\bdevops\b/i, /systems engineer/i],
    bodyCues: [/terraform/i, /kubernetes/i, /provisioning/i, /\biac\b/i, /cloud infrastructure/i],
  },
  {
    family: 'sre',
    titleCues: [/\bsre\b/i, /site reliability/i, /reliability engineer/i, /production engineer/i],
    bodyCues: [/on.call/i, /incident/i, /\bslo\b/i, /error budget/i, /postmortem/i, /observability/i],
  },
  {
    family: 'data',
    titleCues: [/data engineer/i, /analytics engineer/i, /data scientist/i, /data platform/i],
    bodyCues: [/\betl\b/i, /data pipeline/i, /warehouse/i, /spark/i, /airflow/i, /\bdbt\b/i, /snowflake/i],
  },
  {
    family: 'ml',
    titleCues: [/machine learning/i, /\bml\b/i, /\bai engineer/i, /applied ai/i, /applied scientist/i, /\bmlops\b/i],
    bodyCues: [/model training/i, /inference/i, /pytorch/i, /tensorflow/i, /embeddings/i, /\bllm\b/i, /\brag\b/i],
  },
  {
    family: 'security',
    titleCues: [/security/i, /\bappsec\b/i, /detection engineer/i, /trust and safety/i],
    bodyCues: [/threat model/i, /vulnerabilit/i, /siem/i, /detection engineering/i, /compliance/i],
  },
  {
    family: 'fullstack',
    titleCues: [/full.?stack/i],
    bodyCues: [/end.to.end ownership/i, /front.?end and back.?end/i],
  },
];

const FAMILY_AFFINITY: Record<string, Record<string, number>> = {
  backend: { backend: 1.0, fullstack: 0.85, platform: 0.82, infrastructure: 0.78, sre: 0.72, data: 0.65, ml: 0.6, general_swe: 0.9 },
  fullstack: { fullstack: 1.0, backend: 0.85, frontend: 0.85, platform: 0.72, ml: 0.55, general_swe: 0.9 },
  frontend: { frontend: 1.0, fullstack: 0.85, mobile: 0.62, design: 0.5, general_swe: 0.8 },
  platform: { platform: 1.0, infrastructure: 0.9, backend: 0.82, sre: 0.82, general_swe: 0.85 },
  infrastructure: { infrastructure: 1.0, platform: 0.9, sre: 0.88, backend: 0.78, general_swe: 0.82 },
  sre: { sre: 1.0, infrastructure: 0.88, platform: 0.82, backend: 0.72, general_swe: 0.8 },
  ml: { ml: 1.0, data: 0.78, backend: 0.65, fullstack: 0.58, platform: 0.6, general_swe: 0.78 },
  data: { data: 1.0, ml: 0.78, backend: 0.65, analytics: 0.62, general_swe: 0.72 },
  security: { security: 1.0, infrastructure: 0.68, backend: 0.62, platform: 0.6, general_swe: 0.7 },
  mobile: { mobile: 1.0, frontend: 0.62, fullstack: 0.55, general_swe: 0.75 },
  general_swe: { general_swe: 1.0, backend: 0.9, fullstack: 0.9, platform: 0.85, frontend: 0.8, infrastructure: 0.8, sre: 0.8, ml: 0.78, data: 0.72, security: 0.7, mobile: 0.75 },
};

const SKILL_VOCAB = [
  'typescript', 'javascript', 'python', 'java', 'golang', 'rust', 'c++', 'c#', '.net',
  'react', 'next.js', 'node.js', 'nestjs', 'fastapi', 'django', 'spring', 'postgresql',
  'sql', 'mongodb', 'redis', 'kafka', 'docker', 'kubernetes', 'terraform', 'aws', 'azure',
  'gcp', 'graphql', 'pytorch', 'tensorflow', 'llm', 'rag', 'microservices', 'distributed systems',
  'ci/cd', 'playwright', 'linux', 'spark', 'airflow', 'snowflake',
];

export function classifyRoleFamily(title: string, description = ''): RoleFamily {
  const t = title ?? '';
  const d = description ?? '';
  let bestFamily: RoleFamily = 'general_swe';
  let bestScore = 0;

  for (const spec of ROLE_FAMILIES) {
    let score = 0;
    for (const re of spec.titleCues) {
      if (re.test(t)) score += 3;
    }
    for (const re of spec.bodyCues) {
      if (re.test(d)) score += 0.5;
    }
    if (score > bestScore) {
      bestScore = score;
      bestFamily = spec.family;
    }
  }
  return bestFamily;
}

export function inferCandidateFamilies(profile: CandidateProfile, candidateCorpus: string): RoleFamily[] {
  const families = new Set<RoleFamily>();
  for (const title of profile.targetJobTitles ?? []) {
    families.add(classifyRoleFamily(title, candidateCorpus));
  }
  if (families.size === 0) families.add('general_swe');
  return Array.from(families);
}

export function detectTitleSeniorityLevel(title: string): SeniorityLevel {
  const t = (title ?? '').toLowerCase();
  if (/\b(intern|internship|co-op|coop)\b/.test(t)) return 'intern';
  if (/\b(engineering manager|director|vp|vice president|head of|chief|cto)\b/.test(t)) return 'manager';
  if (/\b(staff|principal|distinguished|fellow)\b/.test(t)) return 'staff';
  if (/\b(lead|tech lead|technical lead)\b/.test(t)) return 'lead';
  if (/\b(senior|sr\.?|l5|l6|ic4|ic5|e5|e6|sde\s*(?:iii|3)|engineer\s*(?:iii|3))\b/.test(t)) return 'senior';
  if (/\b(new grad|entry|junior|jr\.?|associate|graduate|university grad|i\b|l3|e3|sde\s*1)\b/.test(t)) return 'entry';
  return 'mid';
}

export interface RoleShapeScoreBreakdown {
  roleFamily: RoleFamily;
  jobSeniority: SeniorityLevel;
  roleAffinityScore: number;   // 0..30
  skillCoverageScore: number;  // 0..25
  matchedSkills: string[];
  missingSkills: string[];
}

export function scoreRoleShape(input: {
  jobTitle: string;
  descriptionText: string;
  profile: CandidateProfile;
  candidateSkills: string[];
  candidateCorpus: string;
}): RoleShapeScoreBreakdown {
  const jobFamily = classifyRoleFamily(input.jobTitle, input.descriptionText);
  const jobSeniority = detectTitleSeniorityLevel(input.jobTitle);
  const candidateFamilies = inferCandidateFamilies(input.profile, input.candidateCorpus);

  let bestAffinity = 0.45;
  for (const cf of candidateFamilies) {
    if (cf === jobFamily) {
      bestAffinity = 1.0;
      break;
    }
    const aff = FAMILY_AFFINITY[cf]?.[jobFamily] ?? FAMILY_AFFINITY[jobFamily]?.[cf] ?? 0.45;
    if (aff > bestAffinity) bestAffinity = aff;
  }

  // Non-engineering targets shouldn't get penalized if candidate targets them
  const roleAffinityScore = Math.round(bestAffinity * 30);

  // Requirement / skill coverage
  const corpusLow = `${input.candidateSkills.join(' ')} ${input.candidateCorpus}`.toLowerCase();
  const jobLow = `${input.jobTitle} ${input.descriptionText}`.toLowerCase();

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const term of SKILL_VOCAB) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    if (re.test(jobLow)) {
      if (re.test(corpusLow)) matchedSkills.push(term);
      else missingSkills.push(term);
    }
  }

  // Also check explicit candidate skill names mentioned in the JD
  for (const sk of input.candidateSkills) {
    const norm = sk.trim().toLowerCase();
    if (!norm || norm.length < 2) continue;
    if (jobLow.includes(norm) && !matchedSkills.includes(norm)) {
      matchedSkills.push(norm);
    }
  }

  const totalTerms = matchedSkills.length + missingSkills.length;
  let skillCoverageScore: number;
  if (!input.descriptionText || input.descriptionText.trim().length < 60) {
    // Missing description cap mirrors CareerOS (neutral mid coverage)
    skillCoverageScore = 15;
  } else if (totalTerms === 0) {
    skillCoverageScore = 16;
  } else {
    skillCoverageScore = Math.round((matchedSkills.length / totalTerms) * 25);
  }

  return {
    roleFamily: jobFamily,
    jobSeniority,
    roleAffinityScore,
    skillCoverageScore,
    matchedSkills: matchedSkills.slice(0, 15),
    missingSkills: missingSkills.slice(0, 10),
  };
}
