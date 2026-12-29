const REMOTE_KEYWORDS = ['remote', 'anywhere', 'distributed', 'work from home', 'wfh'];

function isRemoteLocation(locationText: string): boolean {
  const l = locationText.toLowerCase();
  return REMOTE_KEYWORDS.some((kw) => l.includes(kw));
}

function locationSegments(locationText: string): string[] {
  // Greenhouse often returns "San Francisco, CA | Seattle, WA"
  return locationText
    .split('|')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function segmentMatchesTarget(segment: string, target: string): boolean {
  const t = target.toLowerCase().trim();
  if (t === 'remote') return false; // handled separately
  // Match if the segment contains the city or state from the target
  const targetParts = t.split(',').map((p) => p.trim());
  // Require at least 3 chars — prevents 2-char state codes like "wa" or "ny"
  // from substring-matching inside unrelated words (e.g. "wa" in "taiwan")
  return targetParts.some((part) => part.length > 2 && segment.includes(part));
}

export function scoreLocation(
  locationText: string,
  targetLocations: string[],
  isOpenToRemote: boolean,
): number {
  // Explicit remote listing
  if (isRemoteLocation(locationText)) {
    return isOpenToRemote ? 30 : 0;
  }

  const segments = locationSegments(locationText);
  const nonRemoteTargets = targetLocations.filter((t) => t.toLowerCase() !== 'remote');

  // Any segment matches a target location
  const hasLocationMatch = segments.some((seg) =>
    nonRemoteTargets.some((target) => segmentMatchesTarget(seg, target)),
  );
  if (hasLocationMatch) return 30;

  // No direct location match but candidate is open to remote (hybrid/flexible possibility)
  if (isOpenToRemote) return 5;

  return 0;
}
