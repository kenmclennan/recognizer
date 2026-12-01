const BASE_RULES = ["Read(**/.recognizer/**)", "Edit(**/.recognizer/**)"];

const CARVE_OUTS = [
  "Read(!**/.recognizer/config.yaml)",
  "Edit(!**/.recognizer/config.yaml)",
];

export const DENY_RULES = [...BASE_RULES, ...CARVE_OUTS];

type Settings = Record<string, unknown>;

export function denyListOf(settings: Settings): string[] {
  return ((settings.permissions as Settings | undefined)?.deny ??
    []) as string[];
}

export function arrangedDenyRules(present: string[]): {
  deny: string[];
  changes: string[];
} {
  const deny = [...present];
  const changes: string[] = [];

  for (const rule of BASE_RULES.filter((one) => !deny.includes(one))) {
    deny.push(rule);
    changes.push(`added deny rule ${rule}`);
  }

  for (const rule of CARVE_OUTS) {
    const at = deny.indexOf(rule);
    const lastBase = Math.max(...BASE_RULES.map((one) => deny.indexOf(one)));

    if (at === -1) {
      deny.push(rule);
      changes.push(`added deny rule ${rule}`);
    } else if (at < lastBase) {
      deny.splice(at, 1);
      deny.push(rule);
      changes.push(`moved deny rule ${rule}`);
    }
  }

  return { deny, changes };
}
