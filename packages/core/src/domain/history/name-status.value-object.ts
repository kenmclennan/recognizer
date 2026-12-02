import type { NameStatusEntry } from "../shared/git.port.js";

export class NameStatus {
  private static readonly STATUSES = new Set(["A", "M", "D", "T"]);

  private constructor(private readonly found: readonly NameStatusEntry[]) {}

  static of(stdout: string): NameStatus {
    return new NameStatus(NameStatus.parsed(stdout));
  }

  static ofLines(lines: readonly string[]): NameStatus {
    return new NameStatus(NameStatus.lineEntries(lines));
  }

  entries(): NameStatusEntry[] {
    return [...this.found];
  }

  private static parsed(stdout: string): NameStatusEntry[] {
    const fields = stdout.split("\0");
    const entries: NameStatusEntry[] = [];
    let index = 0;

    while (index < fields.length) {
      const status = fields[index] as string;

      index += 1;

      if (status.startsWith("R")) {
        const from = fields[index];
        const path = fields[index + 1];

        index += 2;

        if (from !== undefined && path !== undefined) {
          entries.push({ status: "R", path, from });
        }

        continue;
      }

      const path = fields[index];

      index += 1;

      if (path === undefined) {
        break;
      }

      if (NameStatus.STATUSES.has(status)) {
        entries.push({ status: status as "A" | "M" | "D" | "T", path });
      }
    }

    return entries;
  }

  private static lineEntries(lines: readonly string[]): NameStatusEntry[] {
    const changes: NameStatusEntry[] = [];

    for (const line of lines) {
      const tab = line.indexOf("\t");

      if (tab < 0) {
        continue;
      }

      const fields = line.split("\t");

      if (fields.length < 2 || fields.some((field) => field === "")) {
        continue;
      }

      const [entry] = NameStatus.parsed(`${fields.join("\0")}\0`);

      if (entry !== undefined) {
        changes.push(entry);
      }
    }

    return changes;
  }
}
