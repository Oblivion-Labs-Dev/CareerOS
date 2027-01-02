import { PERSONA_CONFIG } from '../config/persona.config';
import { AutoApplyProfileLabel, CandidateProfile, ProfileTrack } from '../models/candidate-profile.model';

export interface ProfileMatchContext {
  jobTitle: string;
  departmentName?: string | null;
  descriptionText?: string | null;
  companyName?: string | null;
}

export interface ProfileSelectionResult {
  label: AutoApplyProfileLabel;
  track: Exclude<ProfileTrack, 'NDE'>;
  profileId: string;
  scores: {
    sde: number;
    ai: number;
    newGrad: number;
  };
  reason: string;
}

const NEW_GRAD_TITLE_RE =
  /\b(new\s+grad(?:uate)?|recent\s+grad(?:uate)?|university\s+grad(?:uate)?|campus\s+(?:grad|hire)|early\s+career|entry[- ]level|graduate\s+(?:software|engineer|developer)|class\s+of\s+202[56]|202[56]\s+grad(?:uate)?|associate\s+software\s+engineer|sde\s*(?:i|1)\b|software\s+(?:development\s+)?engineer\s*(?:i|1)\b|swe\s*(?:i|1)\b)\b/i;

const NEW_GRAD_BODY_STRONG_RE =
  /\b(new\s+grad(?:uate)?|recent\s+(?:college\s+|university\s+)?grad(?:uate)?|graduated?\s+(?:within\s+the\s+last|in\s+the\s+past)\s+(?:1|one|12\s+months?)|graduating\s+(?:in\s+)?202[56]|class\s+of\s+202[56]|university\s+recruiting|campus\s+recruiting|early\s+career\s+program|0\s*[-–—to]+\s*1\s+years?|0\s*[-–—to]+\s*2\s+years?|< ?1\s+year|up\s+to\s+1\s+year|less\s+than\s+(?:1|one|2|two)\s+years?|no\s+prior\s+full[- ]time)\b/i;

const MID_SENIOR_GUARD_RE =
  /\b(sde\s*(?:ii|2|iii|3)|engineer\s*(?:ii|2|iii|3|iv|4)|swe\s*(?:ii|2|iii|3)|mid[- ]level|l[456]|ic[345]|e[456])\b/i;

const HIGH_YOE_GUARD_RE =
  /\b(?:[3-9]|1\d)\s*\+?\s*(?:to|-|–)?\s*(?:\d+\s*)?years?\s+(?:of\s+)?(?:professional|industry|software|engineering|work|relevant|hands[- ]on|production|backend|full[- ]?stack|cloud)?\s*experience\b/i;

const AI_TITLE_RE =
  /\b(ai|ml|machine\s+learning|llm|genai|gen\s*ai|generative\s+ai|agent|agentic|rag|nlp|applied\s+ai|artificial\s+intelligence|deep\s+learning|foundation\s+model|prompt\s+engineer|evals?|ai\s+evaluation|llmops|ai\s+safety)\b/i;

const SDE_TITLE_RE =
  /\b(software\s+engineer|software\s+development\s+engineer|software\s+developer|sde|swe|backend|back[- ]end|distributed\s+systems|platform\s+engineer|infrastructure\s+engineer|cloud\s+engineer|systems\s+engineer|site\s+reliability|sre|devops|full[- ]?stack|fullstack|frontend|front[- ]end|api\s+engineer|microservices|product\s+engineer|application\s+engineer|web\s+developer|release\s+engineer)\b/i;

const AI_BODY_PATTERNS: readonly RegExp[] = [
  /\bapplied\s+ai\b/i,
  /\bagentic\b/i,
  /\bai\s+agent/i,
  /\bllm\b/i,
  /\blarge\s+language\s+model/i,
  /\brag\b/i,
  /\bretrieval[- ]augmented/i,
  /\bmcp\b/i,
  /\bmodel\s+context\s+protocol\b/i,
  /\blanggraph\b/i,
  /\blangchain\b/i,
  /\bsemantic\s+kernel\b/i,
  /\bpromptflow\b/i,
  /\bprompt\s+engineering\b/i,
  /\bcontext\s+engineering\b/i,
  /\bai\s+evaluation/i,
  /\bllm[- ]as[- ]a[- ]judge\b/i,
  /\bgroundedness\b/i,
  /\bpyrit\b/i,
  /\bprompt\s+injection\b/i,
  /\bai\s+safety\b/i,
  /\bllmops\b/i,
  /\btool\s+calling\b/i,
  /\bfunction\s+calling\b/i,
  /\bstructured\s+output/i,
  /\bazure\s+ai\s+search\b/i,
  /\bembeddings?\b/i,
  /\bvector\s+(?:database|db|index|search)\b/i,
  /\bpgvector\b/i,
  /\bgenerative\s+ai\b/i,
  /\bgenai\b/i,
  /\bfoundation\s+model/i,
  /\bfine[- ]tuning\b/i,
  /\binference\b/i,
  /\bamazon\s+bedrock\b/i,
  /\bsagemaker\b/i,
  /\bmachine\s+learning\b/i,
  /\bnlp\b/i,
  /\bopenai\b/i,
  /\banthropic\b/i,
  /\bcopilot\b/i,
];

const SDE_BODY_PATTERNS: readonly RegExp[] = [
  /\bdistributed\s+systems?\b/i,
  /\bmicroservices?\b/i,
  /\bevent[- ]driven\b/i,
  /\bsystem\s+design\b/i,
  /\bfault\s+toleran/i,
  /\bhigh\s+availability\b/i,
  /\bcircuit\s+breaker/i,
  /\bsaga\s+pattern\b/i,
  /\bidempoten/i,
  /\bkafka\b/i,
  /\baws\b/i,
  /\bamazon\s+web\s+services\b/i,
  /\bazure\b/i,
  /\bkubernetes\b/i,
  /\bdocker\b/i,
  /\becs\b/i,
  /\beks\b/i,
  /\baks\b/i,
  /\baws\s+cdk\b/i,
  /\blambda\b/i,
  /\bsqs\b/i,
  /\bsns\b/i,
  /\bstep\s+functions\b/i,
  /\bapi\s+gateway\b/i,
  /\bdynamodb\b/i,
  /\bcosmos\s*db\b/i,
  /\bpostgresql\b/i,
  /\bredis\b/i,
  /\belasticsearch\b/i,
  /\bgrpc\b/i,
  /\bprotobuf\b|\bprotocol\s+buffers\b/i,
  /\brest\s+api/i,
  /\bgraphql\b/i,
  /\bci\/cd\b/i,
  /\bgithub\s+actions\b/i,
  /\bazure\s+devops\b/i,
  /\bterraform\b/i,
  /\binfrastructure\s+as\s+code\b/i,
  /\bservice\s+fabric\b/i,
  /\bevent\s+hubs?\b/i,
  /\bdurable\s+task\b/i,
  /\bspring\s+boot\b/i,
  /(?:^|[\s,/|()])(?:\.net|c#)(?=$|[\s,/|();:])/i,
  /\bjava\b/i,
  /\bnode\.js\b/i,
  /\btypescript\b/i,
  /\bgolang\b|\bgo\b/i,
  /\boauth\s*2\.0\b/i,
  /\brbac\b/i,
  /\bscalab/i,
  /\bobservability\b/i,
  /\bslos?\b/i,
];

function resolveProfileIdForTrack(
  track: Exclude<ProfileTrack, 'NDE'>,
  profiles?: CandidateProfile[],
): string {
  if (profiles?.length) {
    const match = profiles.find(
      (p) => p.autoApplyEnabled !== false && p.profileTrack === track,
    );
    if (match) return match.candidateProfileId;
  }
  return PERSONA_CONFIG.profileIds[track];
}

/**
 * Compares a job posting against the 3 auto-apply resume profiles (SDE, AI, NewGrad).
 * NDE is intentionally excluded (personal use only).
 * SDE is the default/main profile unless AI or NewGrad is a better match.
 * Jobs with no strong specialization are labeled 'General' and still apply using SDE.
 */
export function selectBestProfileForJob(
  job?: ProfileMatchContext,
  profiles?: CandidateProfile[],
): ProfileSelectionResult {
  const sdeId = resolveProfileIdForTrack('SDE', profiles);
  if (!job) {
    return {
      label: 'General',
      track: 'SDE',
      profileId: sdeId,
      scores: { sde: 0, ai: 0, newGrad: 0 },
      reason: 'default-sde',
    };
  }

  const title = (job.jobTitle ?? '').trim();
  const body = `${job.departmentName ?? ''} ${job.descriptionText ?? ''}`.trim();

  const hasNewGradTitle = NEW_GRAD_TITLE_RE.test(title);
  const newGradBodyMatches = body.match(new RegExp(NEW_GRAD_BODY_STRONG_RE.source, 'gi')) ?? [];
  const hasMidSeniorTitle = MID_SENIOR_GUARD_RE.test(title);
  const hasHighYoe = HIGH_YOE_GUARD_RE.test(body);

  let newGradScore = 0;
  if (hasNewGradTitle && !hasMidSeniorTitle) newGradScore += 8;
  newGradScore += Math.min(6, newGradBodyMatches.length * 3);
  if (hasMidSeniorTitle) newGradScore -= 6;
  if (hasHighYoe && !hasNewGradTitle) newGradScore -= 4;

  const hasAiTitle = AI_TITLE_RE.test(title);
  const hasSdeTitle = SDE_TITLE_RE.test(title);

  let aiScore = hasAiTitle ? 6 : 0;
  for (const re of AI_BODY_PATTERNS) {
    if (re.test(body)) aiScore += 1;
  }

  let sdeScore = hasSdeTitle ? 4 : 0;
  for (const re of SDE_BODY_PATTERNS) {
    if (re.test(body)) sdeScore += 1;
  }

  const scores = { sde: sdeScore, ai: aiScore, newGrad: Math.max(0, newGradScore) };

  // 1. NewGrad wins when job explicitly targets recent grads / entry-level (~0-1 YOE)
  //    and doesn't ask for mid/senior level or 3+ YOE.
  if (newGradScore >= 6) {
    return {
      label: 'NewGrad',
      track: 'NewGrad',
      profileId: resolveProfileIdForTrack('NewGrad', profiles),
      scores,
      reason: `newgrad(${scores.newGrad})`,
    };
  }

  // 2. AI wins when title is AI-focused (unless SDE body strongly dominates)
  //    or when AI JD signals strictly beat SDE signals with meaningful depth.
  if ((hasAiTitle && aiScore >= sdeScore - 2) || (aiScore >= 5 && aiScore > sdeScore)) {
    return {
      label: 'AI',
      track: 'AI',
      profileId: resolveProfileIdForTrack('AI', profiles),
      scores,
      reason: `ai(${aiScore} vs sde=${sdeScore})`,
    };
  }

  // 3. SDE wins for software/backend/distributed/infra/cloud roles (main default).
  if (hasSdeTitle || sdeScore >= 4) {
    return {
      label: 'SDE',
      track: 'SDE',
      profileId: sdeId,
      scores,
      reason: `sde(${sdeScore} vs ai=${aiScore})`,
    };
  }

  // 4. General fallback — labeled General, uses main SDE profile/resume.
  return {
    label: 'General',
    track: 'SDE',
    profileId: sdeId,
    scores,
    reason: `general->sde(sde=${sdeScore}, ai=${aiScore}, newGrad=${scores.newGrad})`,
  };
}
