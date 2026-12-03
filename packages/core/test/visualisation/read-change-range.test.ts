import { describe, expect, it } from "vitest";
import {
  type ChangeRange,
  CommitId,
  GitRef,
  ReadChangeRangeUseCase,
  RepositoryRoot,
  ViewRange,
} from "../../src/index.js";
import { FakeGit } from "../fakes/fake-git.js";

const BASE = "aaaaaaa1";
const HEAD = "bbbbbbb2";

function readChangeRange(
  fake: FakeGit,
  base: string,
  head: string,
): ChangeRange | null {
  return new ReadChangeRangeUseCase(fake).execute(
    RepositoryRoot.of("/r"),
    ViewRange.between(GitRef.parse(base), GitRef.parse(head)) as ViewRange,
  );
}

function git(): FakeGit {
  const fake = new FakeGit("c0ffee");

  fake.refs.set("main", BASE);
  fake.refs.set("topic", HEAD);

  return fake;
}

describe("readChangeRange", () => {
  it("reads a rename as old then new path", () => {
    const fake = git();

    fake.diffs.set(`${BASE}...${HEAD}`, [
      { status: "R", path: "new.ts", from: "old.ts" },
      { status: "A", path: "added.ts" },
    ]);

    expect(readChangeRange(fake, "main", "topic")).toEqual({
      baseCommit: CommitId.of(BASE),
      headCommit: CommitId.of(HEAD),
      merged: false,
      changes: [
        { status: "R", path: "new.ts", from: "old.ts" },
        { status: "A", path: "added.ts" },
      ],
    });
  });

  it("a diverged branch is not merged and has its changes", () => {
    const fake = git();

    fake.diffs.set(`${BASE}...${HEAD}`, [{ status: "M", path: "a.ts" }]);

    const range = readChangeRange(fake, "main", "topic");

    expect(range?.merged).toBe(false);
    expect(range?.changes).toHaveLength(1);
  });

  it("a head behind the base is merged", () => {
    const fake = git();

    fake.ancestors.add(`${HEAD}>${BASE}`);
    fake.diffs.set(`${BASE}...${HEAD}`, []);

    expect(readChangeRange(fake, "main", "topic")?.merged).toBe(true);
  });

  it("equal commits are not merged and have no changes", () => {
    const fake = git();

    fake.refs.set("same", BASE);
    fake.diffs.set(`${BASE}...${BASE}`, []);

    expect(readChangeRange(fake, "main", "same")).toEqual({
      baseCommit: CommitId.of(BASE),
      headCommit: CommitId.of(BASE),
      merged: false,
      changes: [],
    });
  });

  it("an unknown head or base gives its commit as null and no changes", () => {
    expect(readChangeRange(git(), "main", "ghost")).toEqual({
      baseCommit: CommitId.of(BASE),
      headCommit: null,
      merged: false,
      changes: [],
    });
    expect(readChangeRange(git(), "ghost", "topic")).toEqual({
      baseCommit: null,
      headCommit: CommitId.of(HEAD),
      merged: false,
      changes: [],
    });
  });

  it("option-shaped refs never become a range to read", () => {
    expect(
      ViewRange.between(GitRef.parse("--output=x"), GitRef.parse("topic")),
    ).toBeNull();
    expect(
      ViewRange.between(GitRef.parse("main"), GitRef.parse("a..b")),
    ).toBeNull();
  });

  it("a folder outside git returns null", () => {
    expect(readChangeRange(new FakeGit(null), "main", "topic")).toBe(null);
  });

  it("returns null when git could not diff", () => {
    expect(readChangeRange(git(), "main", "topic")).toBe(null);
  });
});
