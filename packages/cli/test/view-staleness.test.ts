import { CommitId, GitRef, StaleReason, View } from "@recognizer/core";

const HEAD = CommitId.of("1".repeat(40));
const BASE = CommitId.of("2".repeat(40));

import { describe, expect, it } from "vitest";

const change = View.of({
  schema_version: 4,
  description: "p",
  commit: null,
  change: { base: "main", head: "feat" },
  steps: [],
});

const pick = {
  step: 2,
  kind: "pick" as const,
  path: "a.py",
  what: "module" as const,
};

describe("staleReasons", () => {
  it("reports a head git does not know", () => {
    expect(
      change.staleReasons([], {
        headCommit: null,
        baseCommit: BASE,
        merged: false,
      }),
    ).toEqual([{ kind: "head-missing", head: GitRef.of("feat") }]);
  });

  it("reports a merged head", () => {
    expect(
      change.staleReasons([], {
        headCommit: HEAD,
        baseCommit: BASE,
        merged: true,
      }),
    ).toEqual([
      { kind: "merged", head: GitRef.of("feat"), base: GitRef.of("main") },
    ]);
  });

  it("keeps a head ahead of or equal to its base live", () => {
    expect(
      change.staleReasons([], {
        headCommit: HEAD,
        baseCommit: BASE,
        merged: false,
      }),
    ).toEqual([]);
  });

  it("reports an unresolved pick alone", () => {
    expect(change.staleReasons([pick], null)).toEqual([
      { kind: "pick-unresolved", step: 2, path: "a.py" },
    ]);
  });

  it("reports a missing pick and a merged head together", () => {
    expect(
      change.staleReasons([pick], {
        headCommit: HEAD,
        baseCommit: BASE,
        merged: true,
      }),
    ).toHaveLength(2);
  });

  it("adds no git reason with no answer from git or no range", () => {
    expect(change.staleReasons([], null)).toEqual([]);
    expect(
      change.with({ change: undefined }).staleReasons([], {
        headCommit: null,
        baseCommit: null,
        merged: false,
      }),
    ).toEqual([]);
  });

  it("adds no reason for an unknown base", () => {
    expect(
      change.staleReasons([], {
        headCommit: HEAD,
        baseCommit: null,
        merged: false,
      }),
    ).toEqual([]);
  });

  it("words each reason", () => {
    expect(
      StaleReason.of({
        kind: "merged",
        head: GitRef.of("f"),
        base: GitRef.of("m"),
      }).text(),
    ).toBe("head f is merged into m");
    expect(
      StaleReason.of({ kind: "head-missing", head: GitRef.of("f") }).text(),
    ).toBe("head f is not in the repository");
    expect(
      StaleReason.of({ kind: "pick-unresolved", step: 3, path: "a.py" }).text(),
    ).toBe("step 3 a.py no longer resolves");
  });
});
