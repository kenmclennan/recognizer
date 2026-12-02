export function findingGroupKey(pattern: string): string {
  const fixed: string[] = [];

  for (const segment of pattern.split(".")) {
    if (segment.startsWith("<")) {
      break;
    }

    fixed.push(segment);
  }

  return `kind:${fixed.join(".")}`;
}
