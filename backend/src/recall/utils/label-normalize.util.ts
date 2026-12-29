export function normalizeLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[*?()\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function labelsMatch(storedLabel: string, fieldLabel: string): boolean {
  const stored = normalizeLabel(storedLabel);
  const field = normalizeLabel(fieldLabel);
  if (!stored) return false;
  if (field === stored) return true;
  if (!stored.includes(' ') || stored.length < 10) return false;
  const escaped = stored.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\W)${escaped}(?:$|\\W)`).test(field);
}
