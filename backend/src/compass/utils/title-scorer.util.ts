const MANAGEMENT_EXCLUDE_RE =
  /\b(director|vp|v\.p\.|vice president|head of|engineering manager|engineering lead|technical lead|tech lead|founding engineer|member of technical staff|chief|cto|ceo|cfo|coo|president|advisor|distinguished|fellow|compensation partner|people partner|business partner|partner engineer)\b/i;

const MEDICAL_EXCLUDE_RE =
  /\b(physician|nurse|nursing|doctor|pharmacist|pharmacy|therapist|psychiatrist|psychologist|dentist|dental|clinician|medical assistant|medical director|optometrist|audiologist|dietitian|paramedic|phlebotomist|radiologist|surgeon|anesthesiologist|practitioner|midwife|patient care|care coordinator|veterinarian|pathologist|hygienist|health coach)\b/i;

const NON_SWE_EXCLUDE_RE =
  /\b(field service|field engineer|field application|service engineer|commissioning|maintenance|facilities|manufacturing|mechanical|electrical|civil|structural|chemical|process engineer|industrial engineer|aerospace|propulsion|thermal|optical|rf engineer|analog|silicon|asic|fpga|pcb|hardware engineer|biomedical|av engineer|audio visual|broadcast|it support|it operations|it engineer|desktop support|help\s?desk|technical support|support engineer|customer support|customer engineer|customer success|sales engineer|solutions? engineer|solutions? architect|pre-?sales|demo engineer|consulting engineer|implementation consultant|deployment strategist|professional services|migration engineer|gtm|revenue operations|marketing|growth marketing|grc engineer|soc engineer|compliance engineer|audit|risk engineer|cyber evaluations|red team|penetration tester|security analyst|design engineer|ux engineer|ux designer|ui designer|graphic designer|product designer|brand designer|content designer|data scientist|research scientist|applied scientist|research engineer|machine learning|ml engineer|mlops|ml software engineer|data engineer|analytics engineer|bi engineer|business intelligence|product manager|program manager|project manager|scrum master|agile coach|account executive|recruiter|talent acquisition|human resources|hr|finance|accounting|legal|counsel|attorney|paralegal|supply chain|warehouse|driver|courier|technician|specialist|coordinator|analyst|representative|network engineer|network development engineer|network automation engineer|network infrastructure engineer|cloud network engineer|nde|u\.s\. government|federal|cleared|ts\/sci|secret clearance|public sector)\b/i;

const CORE_SWE_PHRASES: readonly string[] = [
  'software engineer',
  'software developer',
  'software development engineer',
  'backend engineer',
  'back-end engineer',
  'backend developer',
  'full stack engineer',
  'full-stack engineer',
  'fullstack engineer',
  'full stack developer',
  'full-stack developer',
  'frontend engineer',
  'front-end engineer',
  'frontend developer',
  'ai engineer',
  'applied ai engineer',
  'agentic ai engineer',
  'ai software engineer',
  'ai agent engineer',
  'ai backend engineer',
  'ai platform engineer',
  'ai infrastructure engineer',
  'ai systems engineer',
  'ai product engineer',
  'ai evals engineer',
  'ai evaluation engineer',
  'ai automation engineer',
  'ai integration engineer',
  'llm engineer',
  'genai engineer',
  'generative ai engineer',
  'distributed systems engineer',
  'platform engineer',
  'infrastructure engineer',
  'cloud engineer',
  'systems engineer',
  'site reliability engineer',
  'devops engineer',
  'api engineer',
  'product engineer',
  'application engineer',
  'web engineer',
  'web developer',
  'mobile engineer',
  'ios engineer',
  'android engineer',
  'embedded software engineer',
  'firmware engineer',
  'security software engineer',
  'forward deployed software engineer',
  'forward deployed engineer',
  'automation engineer',
  'tools engineer',
  'build engineer',
  'release engineer',
  'reliability engineer',
  'data platform engineer',
];

const CORE_SWE_ACRONYMS_RE = /\b(swe|sde|sre)\b/i;
const ENG_ROLE_NOUN_RE = /\b(engineer|developer|programmer)\b/i;
const ENG_DOMAIN_MODIFIER_RE =
  /\b(software|backend|back-end|frontend|front-end|full[- ]?stack|cloud|platform|infra|infrastructure|distributed|systems|devops|python|java|typescript|javascript|node\.?js|golang|rust|c\+\+|c#|\.net|kubernetes|api|microservices|database|storage|networking|compiler|runtime|web|mobile|ios|android|ai|llm|rag|agent|genai|nlp|search|ranking|payments|core|product|application|integration|devex|sdk|cli|tooling)\b/i;

export function scoreTitle(jobTitle: string, targetTitles: string[]): number {
  const t = jobTitle.toLowerCase().trim();
  if (!t) return 0;

  if (MANAGEMENT_EXCLUDE_RE.test(t) || MEDICAL_EXCLUDE_RE.test(t) || NON_SWE_EXCLUDE_RE.test(t)) {
    return 0;
  }
  if (
    /\bclinical\b/i.test(t) &&
    !/\b(software engineer|software developer|backend|frontend|full[- ]?stack|ai engineer|applied ai)\b/i.test(t)
  ) {
    return 0;
  }

  const normalizedTargets = targetTitles.map((tt) => tt.toLowerCase().trim()).filter(Boolean);

  // Exact match against user's target titles
  if (normalizedTargets.some((tt) => tt === t)) return 50;

  // Job title contains a full target title OR explicit core SWE/AI/ML phrase
  if (
    normalizedTargets.some((tt) => t.includes(tt)) ||
    CORE_SWE_PHRASES.some((phrase) => t.includes(phrase))
  ) {
    return 45;
  }

  // Recognized SWE acronym or domain-qualified engineer/developer title
  if (
    CORE_SWE_ACRONYMS_RE.test(t) ||
    (ENG_ROLE_NOUN_RE.test(t) && ENG_DOMAIN_MODIFIER_RE.test(t))
  ) {
    return 35;
  }

  return 0;
}
