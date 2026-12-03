import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RepositoryRoot, type ScanCacheRepository } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { ScanCacheAdapter } from "../../src/adapters/filesystem/scan-cache-adapter.js";
import { FakeScanCache } from "../support/index.js";

function suite(
  title: string,
  make: (files: Record<string, string>) => {
    cache: ScanCacheRepository;
    root: string;
  },
): void {
  describe(title, () => {
    it("a seeded folder reads back its scan files", () => {
      const { cache, root } = make({
        "scan.python.json": "{}",
        "scan.typescript.json": "[]",
      });

      expect(cache.read(RepositoryRoot.of(root))).toEqual([
        { file: "scan.python.json", text: "{}" },
        { file: "scan.typescript.json", text: "[]" },
      ]);
    });

    it("a folder with no scans reads back nothing", () => {
      const { cache, root } = make({});

      expect(cache.read(RepositoryRoot.of(root))).toEqual([]);
    });
  });
}

suite("Scan cache contract (fake)", (files) => {
  const cache = new FakeScanCache();

  cache.files.set(
    "/repo",
    Object.entries(files)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([file, text]) => ({ file, text })),
  );

  return { cache, root: "/repo" };
});

suite("Scan cache contract (real adapter)", (files) => {
  const root = makeTempDir("scan-cache-contract-");
  const folder = join(root, ".recognizer", "cache");

  mkdirSync(folder, { recursive: true });

  for (const [file, text] of Object.entries(files)) {
    writeFileSync(join(folder, file), text);
  }

  return { cache: new ScanCacheAdapter(), root };
});

describe("Scan cache adapter on a cache folder it cannot list", () => {
  it("reads nothing when the cache folder is absent", () => {
    const root = makeTempDir("scan-cache-absent-");

    expect(new ScanCacheAdapter().read(RepositoryRoot.of(root))).toEqual([]);
  });

  it("reads nothing when a file stands where the cache folder should be", () => {
    const root = makeTempDir("scan-cache-not-folder-");

    mkdirSync(join(root, ".recognizer"), { recursive: true });
    writeFileSync(join(root, ".recognizer", "cache"), "");

    expect(new ScanCacheAdapter().read(RepositoryRoot.of(root))).toEqual([]);
  });

  it.skipIf(process.getuid?.() === 0)(
    "throws the read error when the cache folder exists but is unreadable",
    () => {
      const root = makeTempDir("scan-cache-unreadable-");
      const folder = join(root, ".recognizer", "cache");

      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "scan.python.json"), "{}");
      chmodSync(folder, 0o000);

      try {
        expect(() =>
          new ScanCacheAdapter().read(RepositoryRoot.of(root)),
        ).toThrow(/EACCES/);
      } finally {
        chmodSync(folder, 0o755);
      }
    },
  );
});
