// Companies the user wants to apply to manually — autopilot will skip these
const BLOCKED_COMPANIES = new Set([
  // MAANG
  'google', 'alphabet', 'youtube', 'deepmind',
  'apple',
  'amazon', 'aws', 'amazon web services',
  'netflix',
  'meta', 'facebook', 'instagram', 'whatsapp', 'oculus', 'meta platforms',
  // Microsoft + subsidiaries
  'microsoft', 'linkedin', 'github',
  // User-specified
  'stripe',
  // Twitter/X
  'twitter', 'x', 'x corp',
]);

export function isBlocklistedCompany(companyName: string): boolean {
  const lower = companyName.toLowerCase().trim();
  for (const blocked of BLOCKED_COMPANIES) {
    if (lower === blocked || lower.startsWith(blocked + ' ') || lower.includes(` ${blocked}`)) {
      return true;
    }
  }
  return false;
}

// Titles that indicate a senior/lead/management or non-target role the user does not want Autopilot to apply to
const SENIOR_RE = /\b(senior|sr\.?|lead|staff|principal|director|head of|vp\b|vice president|engineering manager|chief)\b/i;

const NON_TARGET_ROLE_RE =
  /\b(pmts|embedded|firmware|qa|quality assurance|engineer in test|sdet|escalation engineer|av\s+engineer|developer advocate|devrel|solutions architect|sales engineer|field engineer|support engineer|it support|help desk|hardware engineer|mechanical engineer|electrical engineer|account executive|recruiter|product manager|program manager|project manager|technical writer|security operations|molecular design|detection engineer|intern|founding|federal|clearance|secret|dublin|london|vietnam|israel|argentina|gtm engineer|forward deployed|architect|security engineer|manufacturing|local product)\b|da nang|solutions?\s+engineer/i;

export function isSeniorRole(jobTitle: string): boolean {
  return SENIOR_RE.test(jobTitle) || NON_TARGET_ROLE_RE.test(jobTitle);
}
