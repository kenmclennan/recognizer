import { CommitId } from "../shared/commit-id.value-object.js";
import type { Parsed } from "./history-log.value-object.js";

export type Checks = "passing" | "failing" | "pending" | "none";

export interface PullRequestRow {
  readonly number: number;
  readonly title: string;
  readonly branch: string;
  readonly sha: string;
  readonly author: string;
  readonly time: number;
  readonly draft: boolean;
  readonly checks: Checks;
}

export type PullState = "open" | "draft" | "merged" | "closed";

export interface PullDetail {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly state: PullState;
  readonly author: string;
  readonly checks: Checks;
}

interface Check {
  readonly status?: unknown;
  readonly conclusion?: unknown;
  readonly state?: unknown;
}

export class PullRequests {
  private static readonly FAILING: ReadonlySet<string> = new Set([
    "FAILURE",
    "ERROR",
    "TIMED_OUT",
    "CANCELLED",
    "STARTUP_FAILURE",
    "ACTION_REQUIRED",
  ]);

  private constructor(private readonly found: unknown) {}

  static of(found: unknown): PullRequests {
    return new PullRequests(found);
  }

  static ofReply(
    reply: { readonly status: string; readonly document: unknown } | null,
  ): PullRequests {
    return new PullRequests(
      reply === null || reply.status !== "ok" ? null : reply.document,
    );
  }

  parsed(): Parsed<PullRequestRow> {
    const found = this.found;

    if (!Array.isArray(found)) {
      return { rows: [], skipped: 1 };
    }

    const rows: PullRequestRow[] = [];
    let skipped = 0;

    for (const entry of found) {
      const row = PullRequests.rowOf(entry);

      if (row === null) {
        skipped += 1;
      } else {
        rows.push(row);
      }
    }

    return { rows, skipped };
  }

  detail(): PullDetail | null {
    const found = this.found;
    const entry = Array.isArray(found) ? found[0] : found;

    if (typeof entry !== "object" || entry === null) {
      return null;
    }

    const one = entry as Record<string, unknown>;
    const state = PullRequests.stateOf(one.state, one.isDraft === true);

    if (
      typeof one.number !== "number" ||
      typeof one.title !== "string" ||
      state === null
    ) {
      return null;
    }

    const author = one.author as { login?: unknown; name?: unknown } | null;

    return {
      number: one.number,
      title: one.title,
      body: typeof one.body === "string" ? one.body : "",
      state,
      author: String(author?.login ?? author?.name ?? ""),
      checks: PullRequests.checksOf(one.statusCheckRollup),
    };
  }

  static checksOf(rollup: unknown): Checks {
    if (!Array.isArray(rollup) || rollup.length === 0) {
      return "none";
    }

    const outcomes = rollup.map((entry) =>
      PullRequests.outcomeOf(entry as Check),
    );

    if (outcomes.includes("failing")) {
      return "failing";
    }

    return outcomes.includes("pending") ? "pending" : "passing";
  }

  private static outcomeOf(check: Check): Exclude<Checks, "none"> {
    if (typeof check.state === "string") {
      if (PullRequests.FAILING.has(check.state)) {
        return "failing";
      }

      return check.state === "SUCCESS" ? "passing" : "pending";
    }

    if (check.status !== "COMPLETED") {
      return "pending";
    }

    if (
      typeof check.conclusion === "string" &&
      PullRequests.FAILING.has(check.conclusion)
    ) {
      return "failing";
    }

    return "passing";
  }

  private static rowOf(entry: unknown): PullRequestRow | null {
    if (typeof entry !== "object" || entry === null) {
      return null;
    }

    const one = entry as Record<string, unknown>;
    const author = one.author as { login?: unknown; name?: unknown } | null;
    const login = author?.login ?? author?.name ?? "";
    const time = Date.parse(String(one.updatedAt));

    if (
      typeof one.number !== "number" ||
      typeof one.title !== "string" ||
      typeof one.headRefName !== "string" ||
      typeof one.headRefOid !== "string" ||
      CommitId.parse(one.headRefOid)?.isFull() !== true ||
      Number.isNaN(time)
    ) {
      return null;
    }

    return {
      number: one.number,
      title: one.title,
      branch: one.headRefName,
      sha: one.headRefOid,
      author: String(login),
      time: Math.floor(time / 1000),
      draft: one.isDraft === true,
      checks: PullRequests.checksOf(one.statusCheckRollup),
    };
  }

  private static stateOf(state: unknown, draft: boolean): PullState | null {
    if (state === undefined) {
      return draft ? "draft" : "open";
    }

    switch (state) {
      case "OPEN":
        return draft ? "draft" : "open";
      case "MERGED":
        return "merged";
      case "CLOSED":
        return "closed";
      default:
        return null;
    }
  }
}
