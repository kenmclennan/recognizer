export const REASON_LIMIT = 8192;

export function boundReason(text: string): string {
  const trimmed = text.trimEnd();

  if (trimmed.length <= REASON_LIMIT) {
    return trimmed;
  }

  let start = trimmed.length - REASON_LIMIT;
  const first = trimmed.charCodeAt(start);

  if (first >= 0xdc00 && first <= 0xdfff) {
    start += 1;
  }

  return trimmed.slice(start);
}
