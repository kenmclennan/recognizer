import type { Finding } from "@recognizer/core";

export class DuplicatedLines {
  constructor(private readonly findings: readonly Finding[]) {}

  byModule(): Record<string, number> {
    const lines = new Map<string, Set<number>>();

    for (const finding of this.findings) {
      for (const member of finding.members ?? []) {
        if (member.lines === undefined) {
          continue;
        }

        const held = lines.get(member.file) ?? new Set<number>();

        for (let line = member.lines[0]; line <= member.lines[1]; line += 1) {
          held.add(line);
        }

        lines.set(member.file, held);
      }
    }

    return Object.fromEntries(
      [...lines].map(([module, held]) => [module, held.size]),
    );
  }
}
