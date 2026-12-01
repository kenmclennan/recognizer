const RUN_PLACEHOLDERS = ["{repository}", "{module}", "{request}"];

export function unsetDescribingProblem(
  command: readonly string[],
  values: Readonly<Record<string, string | number | boolean>>,
): string | null {
  for (const item of command) {
    for (const match of item.matchAll(/\{(\w+)\}/g)) {
      const key = match[1] as string;

      if (!RUN_PLACEHOLDERS.includes(match[0]) && !(key in values)) {
        return `describing.${key} is not set in config.json and the describer publishes no default`;
      }
    }
  }

  return null;
}
