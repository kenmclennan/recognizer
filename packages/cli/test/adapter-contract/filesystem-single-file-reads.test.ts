import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Repository, RepositoryRoot } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { SourceFilesAdapter } from "../../src/adapters/filesystem/source-files-adapter.js";
import { StructureAdapter } from "../../src/adapters/filesystem/structure-adapter.js";
import { WorkTreeAdapter } from "../../src/adapters/filesystem/work-tree-adapter.js";
import { nodeIo } from "../../src/cli.js";

class LockedFolder {
  readonly root: string;

  constructor(
    prefix: string,
    readonly relative: string,
  ) {
    this.root = makeTempDir(prefix);

    mkdirSync(join(this.root, relative), { recursive: true });
    writeFileSync(join(this.root, relative, "module.py"), "x = 1\n");
  }

  locked<T>(read: () => T): T {
    chmodSync(join(this.root, this.relative), 0o000);

    try {
      return read();
    } finally {
      chmodSync(join(this.root, this.relative), 0o755);
    }
  }

  async lockedAsync<T>(read: () => Promise<T>): Promise<T> {
    chmodSync(join(this.root, this.relative), 0o000);

    try {
      return await read();
    } finally {
      chmodSync(join(this.root, this.relative), 0o755);
    }
  }
}

const asRoot = process.getuid?.() === 0;

describe("Work tree adapter on a single file", () => {
  it("answers an absent file as absent", async () => {
    const root = RepositoryRoot.of(makeTempDir("work-tree-absent-"));
    const tree = new WorkTreeAdapter();

    expect(await tree.isFile(root, "gone.py")).toBe(false);
    expect(await tree.exists(root, "gone.py")).toBe(false);
    expect(await tree.stamp(root, "gone.py")).toBeNull();
    expect(await tree.hash(root, "gone.py")).toBeNull();
  });

  it.skipIf(asRoot)(
    "throws the read error for a file it cannot reach",
    async () => {
      const folder = new LockedFolder("work-tree-locked-", "src");
      const root = RepositoryRoot.of(folder.root);
      const tree = new WorkTreeAdapter();

      await folder.lockedAsync(async () => {
        await expect(tree.isFile(root, "src/module.py")).rejects.toThrow(
          /EACCES/,
        );
        await expect(tree.exists(root, "src/module.py")).rejects.toThrow(
          /EACCES/,
        );
        await expect(tree.stamp(root, "src/module.py")).rejects.toThrow(
          /EACCES/,
        );
        await expect(tree.hash(root, "src/module.py")).rejects.toThrow(
          /EACCES/,
        );
      });
    },
  );
});

describe("Source files adapter reading text", () => {
  it("answers an absent file as absent", () => {
    const root = RepositoryRoot.of(makeTempDir("source-files-absent-"));

    expect(
      new SourceFilesAdapter(nodeIo()).readText(root, "gone.py"),
    ).toBeNull();
  });

  it.skipIf(asRoot)("throws the read error for a file it cannot reach", () => {
    const folder = new LockedFolder("source-files-locked-", "src");
    const root = RepositoryRoot.of(folder.root);

    expect(() =>
      folder.locked(() =>
        new SourceFilesAdapter(nodeIo()).readText(root, "src/module.py"),
      ),
    ).toThrow(/EACCES/);
  });
});

describe("Structure adapter on the scan cache folder", () => {
  it("answers an absent cache folder as an empty repository", () => {
    const root = makeTempDir("structure-absent-");

    expect(new StructureAdapter(nodeIo()).read(RepositoryRoot.of(root))).toBe(
      Repository.empty,
    );
    expect(
      new StructureAdapter(nodeIo()).exists(
        RepositoryRoot.of(join(root, "gone")),
      ),
    ).toBe(false);
  });

  it.skipIf(asRoot)(
    "throws the read error for a cache folder it cannot list",
    () => {
      const folder = new LockedFolder(
        "structure-locked-",
        join(".recognizer", "cache"),
      );

      expect(() =>
        folder.locked(() =>
          new StructureAdapter(nodeIo()).read(RepositoryRoot.of(folder.root)),
        ),
      ).toThrow(/EACCES/);
    },
  );
});
