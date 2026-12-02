import { RepositoryRoot } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { FakeFiles, FilesWorkTree } from "./support/index.js";

const REPO_ROOT = RepositoryRoot.of("/repo");

describe("FilesWorkTree stamp", () => {
  it("changes when a file is rewritten with text of the same length", async () => {
    const files = new FakeFiles();

    files.makeDirectory("/repo");
    files.writeFile("/repo/a.py", "return 1\n");

    const tree = new FilesWorkTree(files);
    const before = await tree.stamp(REPO_ROOT, "a.py");

    files.writeFile("/repo/a.py", "return 3\n");

    const after = await tree.stamp(REPO_ROOT, "a.py");

    expect(after?.length).toBe(before?.length);
    expect(after).not.toEqual(before);
  });

  it("is null for a file that is not there", async () => {
    const files = new FakeFiles();

    files.makeDirectory("/repo");

    expect(await new FilesWorkTree(files).stamp(REPO_ROOT, "a.py")).toBeNull();
  });
});
