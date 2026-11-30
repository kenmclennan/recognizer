import { describe, expect, it } from "vitest";
import { type ChangeKind, ChangeKinds } from "../../src/index.js";

const sha = "a".repeat(40);

describe("ChangeKinds", () => {
  it("builds the name text a pick has always written", () => {
    expect(ChangeKinds.commitName("aaaaaaa")).toBe("commit aaaaaaa");
    expect(ChangeKinds.branchName("feat/x")).toBe("branch feat/x");
    expect(ChangeKinds.pullRequestName(1026)).toBe("pull request #1026");
    expect(ChangeKinds.rangeName("2222222", "4444444")).toBe(
      "2222222 to 4444444",
    );
  });

  it("round-trips each kind through its name", () => {
    const cases: { name: string; head: string; kind: ChangeKind }[] = [
      {
        name: ChangeKinds.commitName("aaaaaaa"),
        head: sha,
        kind: { kind: "commit", sha },
      },
      {
        name: ChangeKinds.branchName("feat/x"),
        head: "feat/x",
        kind: { kind: "branch", name: "feat/x" },
      },
      {
        name: ChangeKinds.pullRequestName(1026),
        head: sha,
        kind: { kind: "pr", number: 1026 },
      },
      {
        name: ChangeKinds.rangeName("2222222", "4444444"),
        head: sha,
        kind: { kind: "range", from: "2222222" },
      },
    ];

    for (const one of cases) {
      expect(ChangeKinds.fromName(one.name, one.head)).toEqual(one.kind);
    }
  });
});

describe("fromName", () => {
  it("reads each kind from the name", () => {
    expect(ChangeKinds.fromName("commit aaaaaaa", sha)).toEqual({
      kind: "commit",
      sha,
    });
    expect(ChangeKinds.fromName("branch feat/x", "feat/x")).toEqual({
      kind: "branch",
      name: "feat/x",
    });
    expect(ChangeKinds.fromName("pull request #1026", sha)).toEqual({
      kind: "pr",
      number: 1026,
    });
    expect(ChangeKinds.fromName("2222222 to 4444444", sha)).toEqual({
      kind: "range",
      from: "2222222",
    });
    expect(ChangeKinds.fromName("odd name", sha)).toEqual({ kind: "other" });
  });

  it("treats a branch whose name and head disagree as other", () => {
    expect(ChangeKinds.fromName("branch feat/x", "feat/y")).toEqual({
      kind: "other",
    });
  });

  it("treats a view with no name as other", () => {
    expect(ChangeKinds.fromName(undefined, "b")).toEqual({ kind: "other" });
  });
});
