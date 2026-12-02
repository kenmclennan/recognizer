import { CommitId } from "../shared/commit-id.value-object.js";
import type { NameStatusEntry } from "../shared/git.port.js";
import { NameStatus } from "./name-status.value-object.js";

export interface HistoryRow {
  readonly sha: string;
  readonly short: string;
  readonly parents: string[];
  readonly author: string;
  readonly time: number;
  readonly subject: string;
  readonly chips: string[];
  readonly changes: NameStatusEntry[];
}

export interface BranchRow {
  readonly name: string;
  readonly short: string;
  readonly author: string;
  readonly time: number;
}

export interface Parsed<Row> {
  readonly rows: Row[];
  readonly skipped: number;
}

export class HistoryLog {
  private static readonly REMOTES = new Set(["origin", "upstream"]);

  private constructor(private readonly text: string) {}

  static of(text: string): HistoryLog {
    return new HistoryLog(text);
  }

  parsed(): Parsed<HistoryRow> {
    const rows: HistoryRow[] = [];
    let skipped = 0;

    for (const record of this.text.split("\u001e")) {
      if (record.trim() === "") {
        continue;
      }

      const [header = "", ...rest] = record.split("\n");
      const fields = header.split("\u001f");
      const [sha = "", short = "", parents = "", author, time, subject] =
        fields;
      const seconds = Number(time);

      if (
        fields.length < 7 ||
        CommitId.parse(sha)?.isFull() !== true ||
        !Number.isFinite(seconds)
      ) {
        skipped += 1;

        continue;
      }

      rows.push({
        sha,
        short,
        parents: parents.split(" ").filter((one) => one !== ""),
        author: author ?? "",
        time: seconds,
        subject: subject ?? "",
        chips: HistoryLog.chipsOf(fields[6] ?? ""),
        changes: NameStatus.ofLines(rest).entries(),
      });
    }

    return { rows, skipped };
  }

  private static chipsOf(decorations: string): string[] {
    const chips: string[] = [];

    for (const raw of decorations.split(",")) {
      const entry = raw.trim();

      if (entry === "" || entry === "HEAD") {
        continue;
      }

      const name = entry.startsWith("HEAD -> ")
        ? entry.slice("HEAD -> ".length)
        : entry.startsWith("tag: ")
          ? entry.slice("tag: ".length)
          : entry;

      if (
        HistoryLog.REMOTES.has(name.split("/")[0] ?? "") &&
        name.includes("/")
      ) {
        continue;
      }

      chips.push(name);
    }

    return chips;
  }
}

export class BranchListing {
  private constructor(private readonly text: string) {}

  static of(text: string): BranchListing {
    return new BranchListing(text);
  }

  lineCount(): number {
    return this.text.split("\n").filter((line) => line !== "").length;
  }

  parsed(): Parsed<BranchRow> {
    const rows: BranchRow[] = [];
    let skipped = 0;

    for (const line of this.text.split("\n")) {
      if (line.trim() === "") {
        continue;
      }

      const [name = "", short = "", author = "", time = ""] =
        line.split("\u001f");
      const seconds = Number(time);

      if (name === "" || short === "" || !Number.isFinite(seconds)) {
        skipped += 1;

        continue;
      }

      rows.push({ name, short, author, time: seconds });
    }

    return { rows, skipped };
  }
}
