import { describe, expect, it } from "vitest";
import { ScanBaseline } from "../../src/domain/history/scan-baseline.js";
import {
  adoptScanBaseline,
  clearScanOrigin,
  compareScanBaseline,
  pollScanChanges,
  seedScanBaseline,
  takeScanOrigin,
} from "../../src/index.js";
import { sha256 } from "../fakes/fake-work-tree.js";
import {
  baselineOf,
  pythonRepository,
  pythonWith,
  ROOT,
  ScanWorld,
} from "./scan-world.js";

const HEAD = "abcdef0123456789abcdef0123456789abcdef01";
const SCANNED = "1111111222222233333334444444555555566666";

function commitScans(world: ScanWorld, commits: (string | null)[]): void {
  world.scans.scans = world.scans.scans.map((scan, index) => ({
    ...scan,
    commit: commits[index] ?? null,
  }));
}

function typescriptSample(): { world: ScanWorld } {
  const world = new ScanWorld();

  world.copyFixture("typescript");
  world.useCommittedScan("typescript");
  world.adopt();

  return { world };
}

function sampleOf(language: string): ScanWorld {
  const world = new ScanWorld();

  world.copyFixture(language);
  world.useCommittedScan(language);
  world.adopt();

  return world;
}

describe("ScanBaseline", () => {
  it("the committed typescript scan lists the manifests it read", async () => {
    const { world } = typescriptSample();

    expect(await world.listed()).toEqual([]);
  });

  it("editing a manifest the scan read reports it modified", async () => {
    const { world } = typescriptSample();
    const manifest = world.tree.files.get("api/package.json") as string;

    world.write("api/package.json", `${manifest}\n`);

    expect(await world.listed()).toEqual([["api/package.json", "modified"]]);
  });

  it("deleting a config the scan read reports it deleted", async () => {
    const { world } = typescriptSample();

    world.remove("web/tsconfig.json");

    expect(await world.listed()).toEqual([["web/tsconfig.json", "deleted"]]);
  });

  it("a failed git listing reads as none, so the poll walks and finds an added file", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python"]);

    world.write("app/c.py", "c = 1\n");
    world.repositoryFiles.gitless = true;

    expect(await world.listed(baseline)).toContainEqual(["app/c.py", "added"]);
    expect(world.repositoryFiles.calls[0]).toBe("list");
  });

  it("a successful git listing is used as is", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python"]);

    world.write("app/c.py", "c = 1\n");
    world.write("app/d.py", "d = 1\n");
    world.repositoryFiles.listed = ["app/a.py", "app/b.py", "app/c.py"];

    const changes = await compareScanBaseline(world.ports, baseline, ROOT);
    const kinds = changes.files.map((change) => [change.path, change.kind]);

    expect(kinds).toContainEqual(["app/c.py", "added"]);
    expect(kinds).not.toContainEqual(["app/d.py", "added"]);
  });

  it("an empty git listing is a listing, not a failure", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python"]);

    world.write("app/c.py", "c = 1\n");
    world.repositoryFiles.listed = [];

    const changes = await compareScanBaseline(world.ports, baseline, ROOT);

    expect(changes.files.filter((change) => change.kind === "added")).toEqual(
      [],
    );
  });

  it("a manifest added after the scan is reported added", async () => {
    const { world } = typescriptSample();

    world.write("extra/package.json", "{}\n");

    expect(await world.listed()).toEqual([["extra/package.json", "added"]]);
  });

  it("a page added after the scan is reported added", async () => {
    const { world } = typescriptSample();

    world.write("extra/page.html", "<html></html>\n");

    expect(await world.listed()).toEqual([["extra/page.html", "added"]]);
  });

  it("a manifest under a skipped directory is not reported", async () => {
    const { world } = typescriptSample();

    world.write("node_modules/x/package.json", "{}\n");

    expect(await world.listed()).toEqual([]);
  });

  it("a build file deleted from the kotlin sample is reported deleted", async () => {
    const world = sampleOf("kotlin");

    expect(await world.listed()).toEqual([]);

    world.remove("app/build.gradle.kts");

    expect(await world.listed()).toEqual([["app/build.gradle.kts", "deleted"]]);
  });

  it("a build file added to the kotlin sample is reported added", async () => {
    const world = sampleOf("kotlin");

    world.write("app/other/build.gradle", "\n");

    expect(await world.listed()).toEqual([["app/other/build.gradle", "added"]]);
  });

  it("an absent path that appears is reported added and one that does not is not", async () => {
    const world = new ScanWorld();
    const baseline = pythonWith(world, { input_absent_paths: ["setup.cfg"] });

    expect(await world.listed(baseline)).toEqual([]);

    world.write("setup.cfg", "[options]\n");

    expect(await world.listed(baseline)).toEqual([["setup.cfg", "added"]]);
  });

  it("a new skip marker is reported added", async () => {
    const world = pythonRepository();
    const baseline = pythonWith(world, {
      skip_directories_containing: ["pyvenv.cfg"],
    });

    world.write("env/pyvenv.cfg", "home = /usr\n");

    expect(await world.listed(baseline)).toContainEqual([
      "env/pyvenv.cfg",
      "added",
    ]);
  });

  it("a scan without the input keys reports no added manifest", async () => {
    const world = new ScanWorld();
    const baseline = pythonWith(world, {});

    world.write("extra/package.json", "{}\n");
    world.write("setup.cfg", "\n");

    expect(await world.listed(baseline)).toEqual([]);
  });

  it("candidates does not return a manifest the input rule reports", async () => {
    const world = new ScanWorld();
    const baseline = pythonWith(world, { input_file_globs: ["package.json"] });

    world.write("package.json", "{}\n");
    world.write("a.py", "a = 1\n");
    world.refresh();

    const present = new Set<string>();
    const listing = ["a.py", "package.json"];

    expect(baseline.candidates(listing, present)).toEqual(["a.py"]);
    expect(
      baseline.inputsAdded({
        listing,
        present,
        appearing: new Set(),
      }),
    ).toEqual(["package.json"]);
  });

  it("an edit counts", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python", "typescript"]);

    world.write("app/a.py", "a = 2\n");

    expect(await world.listed(baseline)).toEqual([["app/a.py", "modified"]]);
  });

  it("an added file in a covered language counts", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python"]);

    world.write("app/new.py", "n = 1\n");

    expect(await world.listed(baseline)).toEqual([["app/new.py", "added"]]);
  });

  it("a deleted file counts", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python"]);

    world.remove("app/b.py");

    expect(await world.listed(baseline)).toEqual([["app/b.py", "deleted"]]);
  });

  it("a file edited twice is one entry", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python"]);

    world.write("app/a.py", "a = 2\n");
    world.write("app/a.py", "a = 3\n");

    expect((await world.compare(baseline)).files).toHaveLength(1);
  });

  it("a file edited and then deleted is one deleted entry", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python"]);

    world.write("app/a.py", "a = 2\n");
    world.remove("app/a.py");

    expect(await world.listed(baseline)).toEqual([["app/a.py", "deleted"]]);
  });

  it("an edit made and then reversed does not count", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python"]);

    world.write("app/a.py", "a = 2\n");
    world.write("app/a.py", "a = 1\n");

    expect((await world.compare(baseline)).files).toEqual([]);
  });

  it("a change under the recognizer folder does not count", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python", "typescript"]);

    world.write(".recognizer/views/x.py", "x = 1\n");

    expect((await world.compare(baseline)).files).toEqual([]);
  });

  it("files the python scanner skips do not count", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python"]);

    world.write("app/tests/test_a.py", "x = 1\n");
    world.write("app/conftest.py", "x = 1\n");
    world.write("app/test/b_test.py", "x = 1\n");
    world.write("app/notes.txt", "x\n");
    world.write("venv/pyvenv.cfg", "home = x\n");
    world.write("venv/lib/m.py", "x = 1\n");

    expect(await world.listed(baseline)).toEqual([
      ["venv/pyvenv.cfg", "added"],
    ]);
  });

  it("files the typescript scanner skips do not count", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["typescript"]);

    world.write("web/c.test.ts", "x\n");
    world.write("web/c.spec.tsx", "x\n");
    world.write("web/types.d.ts", "x\n");
    world.write("web/__tests__/d.ts", "x\n");
    world.write("web/tests/d.ts", "x\n");
    world.write("web/readme.md", "x\n");

    expect((await world.compare(baseline)).files).toEqual([]);
  });

  it("a new python file does not count when only typescript was scanned", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["typescript"]);

    world.write("app/new.py", "n = 1\n");

    expect((await world.compare(baseline)).files).toEqual([]);
  });

  it("a mixed change lists exactly its files sorted by path", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python"]);

    world.write("app/z.py", "z = 1\n");
    world.write("app/a.py", "a = 2\n");
    world.remove("app/b.py");

    expect(await world.listed(baseline)).toEqual([
      ["app/a.py", "modified"],
      ["app/b.py", "deleted"],
      ["app/z.py", "added"],
    ]);
  });

  it("a test file new in a directory the recorded selection skips does not count", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python", "typescript"]);

    world.write("app/tests/new.py", "n = 1\n");
    world.write("web/__tests__/new.ts", "n\n");
    world.write("web/.hidden/new.ts", "n\n");

    expect((await world.compare(baseline)).files).toEqual([]);
  });

  it("the baseline holds the hashes the scan recorded and the origin taken before", () => {
    const world = pythonRepository();

    takeScanOrigin(world.ports, world.windows, ROOT, ROOT);
    world.recordScan("python");

    const adopted = adoptScanBaseline(world.ports, world.windows, ROOT, ROOT);
    const baseline = world.baseline();

    expect([...baseline.hashes.keys()].sort()).toEqual([
      "app/a.py",
      "app/b.py",
    ]);
    expect(baseline.hashes.get("app/a.py")).toBe(sha256("a = 1\n"));
    expect(baseline.selections).toHaveLength(1);
    expect(adopted).toEqual({ branch: "main", commit: "abcdef0" });
  });

  it("a scan that cannot be read contributes nothing", () => {
    const world = pythonRepository();

    takeScanOrigin(world.ports, world.windows, ROOT, ROOT);
    adoptScanBaseline(world.ports, world.windows, ROOT, ROOT);

    expect(world.baseline().hashes.size).toBe(0);
    expect(world.baseline().selections).toHaveLength(0);
  });

  it("a verified file is not read again while its stamp holds", async () => {
    const world = pythonRepository();
    const baseline = baselineOf(world, ["python"]);

    expect((await world.compare(baseline)).files).toEqual([]);
    expect(baseline.verifiedCount).toBe(2);
    expect(world.tree.hashed).toHaveLength(2);

    await world.compare(baseline);

    expect(world.tree.hashed).toHaveLength(2);
  });

  it("polling twice with nothing between publishes once", async () => {
    const world = pythonRepository();

    baselineOf(world, ["python"]);
    world.write("app/a.py", "a = 2\n");
    world.refresh();

    const first = await pollScanChanges(world.ports, world.windows, ROOT, ROOT);

    expect(first.changed).toBe(true);
    expect(first.changed && first.changes.files.length).toBeGreaterThan(0);

    const second = await pollScanChanges(
      world.ports,
      world.windows,
      ROOT,
      ROOT,
    );

    expect(second).toEqual({ changed: false });
  });

  it("a poll overtaken by an adoption publishes nothing, and the next poll reports the change", async () => {
    const world = pythonRepository();

    baselineOf(world, ["python"]);
    world.write("app/c.py", "c = 1\n");
    world.refresh();

    let release: () => void = () => {};

    world.tree.gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const overtaken = pollScanChanges(world.ports, world.windows, ROOT, ROOT);

    world.adopt();
    release();
    world.tree.gate = null;

    expect(await overtaken).toEqual({ changed: false });

    const next = await pollScanChanges(world.ports, world.windows, ROOT, ROOT);

    expect(next.changed).toBe(true);
    expect(
      next.changed &&
        next.changes.files.map((change) => [change.path, change.kind]),
    ).toContainEqual(["app/c.py", "added"]);
  });

  it("a poll that finishes with its baseline unchanged still publishes", async () => {
    const world = pythonRepository();

    baselineOf(world, ["python"]);
    world.write("app/c.py", "c = 1\n");
    world.refresh();

    let release: () => void = () => {};

    world.tree.gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    const parked = pollScanChanges(world.ports, world.windows, ROOT, ROOT);

    release();
    world.tree.gate = null;

    const answer = await parked;

    expect(answer.changed).toBe(true);
  });

  it("a poll for a repository with no baseline is not changed", async () => {
    const world = pythonRepository();

    baselineOf(world, ["python"]);
    world.write("app/a.py", "a = 2\n");
    world.refresh();
    clearScanOrigin(world.windows, ROOT, true);

    expect(
      await pollScanChanges(world.ports, world.windows, ROOT, ROOT),
    ).toEqual({ changed: false });
  });

  it("two windows share one baseline", async () => {
    const world = pythonRepository();

    baselineOf(world, ["python"]);
    world.write("app/a.py", "a = 2\n");
    world.refresh();

    const first = await pollScanChanges(world.ports, world.windows, ROOT, ROOT);
    const second = await pollScanChanges(
      world.ports,
      world.windows,
      ROOT,
      ROOT,
    );

    expect(first.changed).toBe(true);
    expect(second).toEqual({ changed: false });
  });

  it("adopting with no pending origin is refused with the Rust message", () => {
    const world = pythonRepository();

    expect(() =>
      adoptScanBaseline(world.ports, world.windows, ROOT, ROOT),
    ).toThrow("no scan is waiting to be adopted");
  });

  it("a moved head lists the changed file and the move", () => {
    const baseline = new ScanBaseline(
      [
        {
          files: [{ path: "a.py", hash: "ha" }],
          selection: {
            extensions: [".py"],
            skipDirectoryNames: [],
            skipDirectoryPrefixes: [],
            skipDirectorySuffixes: [],
            skipDirectoriesContaining: [],
            skipFileGlobs: [],
          },
        },
      ],
      { branch: "main", commit: "c1" },
    );

    expect(
      baseline.compare({
        missing: new Set(),
        modified: new Set(["a.py"]),
        listing: ["a.py"],
        present: new Set(["a.py"]),
        appearing: new Set(),
        head: { branch: "main", commit: "c2abcdef0" },
      }),
    ).toEqual({
      files: [{ path: "a.py", kind: "modified" }],
      moved: { branch: "main", commit: "c2abcde" },
    });
  });

  it("seeding with a recorded scan adopts it and publishes the edits", async () => {
    const world = pythonRepository();

    world.recordScan("python");
    world.write("app/a.py", "a = 2\n");
    world.refresh();

    expect(seedScanBaseline(world.ports, world.windows, ROOT, ROOT)).toBe(true);

    const answer = await pollScanChanges(
      world.ports,
      world.windows,
      ROOT,
      ROOT,
    );

    expect(answer.changed).toBe(true);
    expect(answer.changed && answer.changes.files).toEqual([
      { path: "app/a.py", kind: "modified" },
    ]);
  });

  it("seeding changes nothing when there is nothing to seed", () => {
    const none = pythonRepository();

    expect(seedScanBaseline(none.ports, none.windows, ROOT, ROOT)).toBe(false);
    expect(none.windows.peek(ROOT)).toBeUndefined();

    const empty = pythonRepository();

    empty.recordScan("python", []);

    expect(seedScanBaseline(empty.ports, empty.windows, ROOT, ROOT)).toBe(
      false,
    );
    expect(empty.windows.peek(ROOT)).toBeUndefined();

    const adopted = pythonRepository();
    const baseline = baselineOf(adopted, ["python"]);
    const published = adopted.windows.peek(ROOT)?.published;

    expect(seedScanBaseline(adopted.ports, adopted.windows, ROOT, ROOT)).toBe(
      false,
    );
    expect(adopted.windows.peek(ROOT)?.baseline).toBe(baseline);
    expect(adopted.windows.peek(ROOT)?.published).toBe(published);

    const pending = pythonRepository();

    pending.recordScan("python");
    takeScanOrigin(pending.ports, pending.windows, ROOT, ROOT);

    const origin = pending.windows.peek(ROOT)?.origin;

    expect(seedScanBaseline(pending.ports, pending.windows, ROOT, ROOT)).toBe(
      false,
    );
    expect(pending.windows.peek(ROOT)?.origin).toBe(origin);
    expect(pending.windows.peek(ROOT)?.baseline).toBeNull();
  });

  it("seeding takes the scanned commit as the origin, so a HEAD that moved before the service started is reported", async () => {
    const world = pythonRepository();

    world.recordScan("python");
    commitScans(world, [SCANNED]);
    world.refresh();

    expect(seedScanBaseline(world.ports, world.windows, ROOT, ROOT)).toBe(true);

    const answer = await pollScanChanges(
      world.ports,
      world.windows,
      ROOT,
      ROOT,
    );

    expect(answer.changed).toBe(true);
    expect(answer.changed && answer.changes.files).toEqual([]);
    expect(answer.changed && answer.changes.moved).toEqual({
      branch: "main",
      commit: "abcdef0",
    });
  });

  it("seeding with the scanned commit equal to HEAD reports no move", async () => {
    const world = pythonRepository();

    world.recordScan("python");
    commitScans(world, [HEAD]);
    world.refresh();

    expect(seedScanBaseline(world.ports, world.windows, ROOT, ROOT)).toBe(true);
    expect(
      await pollScanChanges(world.ports, world.windows, ROOT, ROOT),
    ).toEqual({ changed: false });
  });

  it("seeding falls back to HEAD when a scan has no commit or the commits disagree", async () => {
    const arrangements: (string | null)[][] = [
      [null],
      [SCANNED, null],
      [SCANNED, "9999999999999999999999999999999999999999"],
    ];

    for (const commits of arrangements) {
      const world = pythonRepository();

      world.recordScan("python");

      if (commits.length > 1) {
        world.recordScan("typescript");
      }

      commitScans(world, commits);
      world.refresh();

      expect(seedScanBaseline(world.ports, world.windows, ROOT, ROOT)).toBe(
        true,
      );
      expect(world.windows.peek(ROOT)?.baseline?.origin).toEqual({
        branch: "main",
        commit: HEAD,
      });
      expect(
        await pollScanChanges(world.ports, world.windows, ROOT, ROOT),
      ).toEqual({ changed: false });
    }

    const agreeing = pythonRepository();

    agreeing.recordScan("python");
    agreeing.recordScan("typescript");
    commitScans(agreeing, [SCANNED, SCANNED]);
    agreeing.refresh();
    seedScanBaseline(agreeing.ports, agreeing.windows, ROOT, ROOT);

    const answer = await pollScanChanges(
      agreeing.ports,
      agreeing.windows,
      ROOT,
      ROOT,
    );

    expect(answer.changed && answer.changes.moved).toEqual({
      branch: "main",
      commit: "abcdef0",
    });
  });

  it("seeding leaves a missing HEAD alone", async () => {
    const world = pythonRepository();

    world.git.inside = false;
    world.recordScan("python");
    commitScans(world, [SCANNED]);
    world.refresh();

    expect(seedScanBaseline(world.ports, world.windows, ROOT, ROOT)).toBe(true);
    expect(world.windows.peek(ROOT)?.baseline?.origin).toEqual({
      branch: null,
      commit: null,
    });
    expect(
      await pollScanChanges(world.ports, world.windows, ROOT, ROOT),
    ).toEqual({ changed: false });
  });
});
