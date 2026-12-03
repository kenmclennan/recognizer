import { describe, expect, it } from "vitest";
import {
  CommitId,
  ListRenamesSinceUseCase,
  RepositoryRoot,
} from "../../src/index.js";
import { FakeGit } from "../fakes/fake-git.js";

describe("listRenamesSince", () => {
  it("lists each rename as from and to", () => {
    const git = new FakeGit("c0ffee");

    git.renames.set("abcdef1", new Map([["old.ts", "new.ts"]]));

    expect(
      new ListRenamesSinceUseCase(git).execute(
        RepositoryRoot.of("/r"),
        CommitId.of("abcdef1"),
      ),
    ).toEqual([{ from: "old.ts", to: "new.ts" }]);
  });

  it("option-shaped and malformed commits never become a commit id to list from", () => {
    for (const commit of ["--output=x", "abc", "ABCDEF1", ""]) {
      expect(CommitId.parse(commit)).toBeNull();
    }
  });
});
