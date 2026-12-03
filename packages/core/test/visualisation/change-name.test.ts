import { describe, expect, it } from "vitest";
import { type ChangeKind, ChangeName, GitRef, View } from "../../src/index.js";

const sha = "a".repeat(40);

describe("ChangeName", () => {
  it("builds the name text a pick has always written", () => {
    expect(ChangeName.ofCommit("aaaaaaa").value).toBe("commit aaaaaaa");
    expect(ChangeName.ofBranch("feat/x").value).toBe("branch feat/x");
    expect(ChangeName.ofPullRequest(1026).value).toBe("pull request #1026");
    expect(ChangeName.ofRange("2222222", "4444444").value).toBe(
      "2222222 to 4444444",
    );
  });

  it("round-trips each kind through its name", () => {
    const cases: { name: string; head: string; kind: ChangeKind }[] = [
      {
        name: ChangeName.ofCommit("aaaaaaa").value,
        head: sha,
        kind: { kind: "commit", sha },
      },
      {
        name: ChangeName.ofBranch("feat/x").value,
        head: "feat/x",
        kind: { kind: "branch", name: "feat/x" },
      },
      {
        name: ChangeName.ofPullRequest(1026).value,
        head: sha,
        kind: { kind: "pr", number: 1026 },
      },
      {
        name: ChangeName.ofRange("2222222", "4444444").value,
        head: sha,
        kind: { kind: "range", from: "2222222" },
      },
    ];

    for (const one of cases) {
      expect(ChangeName.of(one.name).kind(GitRef.of(one.head))).toEqual(
        one.kind,
      );
    }
  });
});

describe("ChangeName.kind", () => {
  it("reads each kind from the name", () => {
    expect(ChangeName.of("commit aaaaaaa").kind(GitRef.of(sha))).toEqual({
      kind: "commit",
      sha,
    });
    expect(ChangeName.of("branch feat/x").kind(GitRef.of("feat/x"))).toEqual({
      kind: "branch",
      name: "feat/x",
    });
    expect(ChangeName.of("pull request #1026").kind(GitRef.of(sha))).toEqual({
      kind: "pr",
      number: 1026,
    });
    expect(ChangeName.of("2222222 to 4444444").kind(GitRef.of(sha))).toEqual({
      kind: "range",
      from: "2222222",
    });
    expect(ChangeName.of("odd name").kind(GitRef.of(sha))).toEqual({
      kind: "other",
    });
  });

  it("treats a branch whose name and head disagree as other", () => {
    expect(ChangeName.of("branch feat/x").kind(GitRef.of("feat/y"))).toEqual({
      kind: "other",
    });
  });

  it("treats a view with no name as other", () => {
    const view = View.of({
      schema_version: 4,
      description: "d",
      commit: null,
      change: { base: "a", head: "b" },
      steps: [],
    });

    expect(view.change?.kind).toEqual({ kind: "other" });
  });
});
