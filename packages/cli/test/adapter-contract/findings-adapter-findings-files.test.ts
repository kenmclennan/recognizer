import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  DocumentCommit,
  FindingsFileReading,
  PluginName,
  RepositoryRoot,
  type RunScope,
  type SensorFindings,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { FakeFindingsRepository } from "../../../core/test/fakes/fake-findings-repository.js";
import { FindingsAdapter } from "../../src/adapters/filesystem/findings-adapter.js";
import type { FindingsDocument } from "../../src/adapters/filesystem/findings-document-types.js";
import {
  findingsFile,
  overlayFile,
  readStoredFindings,
} from "../../src/adapters/filesystem/findings-files.js";
import { readOverlayDocument } from "../../src/adapters/filesystem/findings-translator.js";
import { type Io, nodeIo } from "../../src/cli.js";
import { Freshness } from "../../src/result-freshness.js";
import { REPO } from "../helpers.js";
import { repositoryFrom } from "../repository-from.js";

const ROOT = "/repo";

function finding(id: string, modules: string[]) {
  return {
    id,
    kind: "duplication",
    severity: "warning" as const,
    principle: "dry",
    summary: id,
    evidence: { modules },
  };
}

function document(overrides: Partial<FindingsDocument> = {}): FindingsDocument {
  return {
    findings_version: 1,
    sensor: { name: "duplication", version: "1" },
    commit: "abc",
    modified: false,
    settings: {},
    findings: [],
    ...overrides,
  };
}

function ioHolding(value: FindingsDocument): Io {
  const file = findingsFile(ROOT, "duplication");

  return {
    readDir: () => [{ name: "duplication.json", kind: "file" }],
    readFile: (path: string) => {
      if (path !== file) {
        throw new Error("missing");
      }

      return JSON.stringify(value);
    },
  } as unknown as Io;
}

const H0 = "0".repeat(64);
const H1 = "1".repeat(64);
const H2 = "2".repeat(64);

const SCAN = repositoryFrom({
  modules: [
    { id: "pkg/a.py", kind: "module" },
    { id: "pkg/b.py", kind: "module" },
  ],
  edges: [],
  foreign: [],
  files: [
    { path: "pkg/a.py", hash: H1 },
    { path: "pkg/b.py", hash: H2 },
  ],
});

function read(
  value: FindingsDocument,
  allowed: string[] | null = null,
  tests: string | null = null,
) {
  return new FindingsFileReading(
    PluginName.of("structure"),
    () => new Freshness(SCAN, tests),
    {
      skip: [],
      allowed,
    },
  ).outcomes(readStoredFindings(ioHolding(value), ROOT))[0];
}

describe("FindingsFileReading judges per module", () => {
  const mixed = document({
    inputs: { "pkg/a.py": H1, "pkg/b.py": H0 },
    findings: [finding("on-a", ["pkg/a.py"]), finding("on-b", ["pkg/b.py"])],
  });

  it("reads a dirty-run document whose modules are all current", () => {
    const outcome = read(
      document({
        modified: true,
        inputs: { "pkg/a.py": H1 },
        findings: [finding("on-a", ["pkg/a.py"])],
      }),
    );

    expect(outcome).toMatchObject({ status: "read", valid: true, hidden: [] });
  });

  it("reads a document from another commit when every module hash matches", () => {
    const outcome = read(
      document({
        commit: "def",
        inputs: { "pkg/a.py": H1, "pkg/b.py": H2 },
        findings: mixed.findings,
      }),
    );

    expect(outcome).toMatchObject({ status: "read", valid: true, hidden: [] });
    expect(
      outcome?.status === "read" && outcome.document.findings,
    ).toHaveLength(2);
  });

  it("reads a reported document whose modules are current and keeps its reported mark", () => {
    const outcome = read(
      document({
        modified: true,
        reported_at: "2026-11-04T00:00:00Z",
        inputs: { "pkg/a.py": H1 },
        findings: [finding("on-a", ["pkg/a.py"])],
      }),
      [],
    );

    expect(outcome).toMatchObject({ status: "read", reported: true });
  });

  it("marks a document with no inputs stale", () => {
    const outcome = read(document({ findings: mixed.findings }));

    expect(outcome).toMatchObject({ status: "read", valid: false });
    expect(
      outcome?.status === "read" && outcome.document.findings,
    ).toHaveLength(0);
    expect(outcome?.status === "read" && outcome.hidden).toHaveLength(2);
  });

  it("keeps the current findings and lists the hidden ones in a valid document", () => {
    const outcome = read(mixed);

    expect(outcome?.status === "read" && outcome.valid).toBe(true);
    expect(
      outcome?.status === "read" && outcome.document.findings.map((f) => f.id),
    ).toEqual(["on-a"]);
    expect(
      outcome?.status === "read" && outcome.hidden.map((f) => f.id),
    ).toEqual(["on-b"]);
  });

  it("hides a finding naming a module the scans lack", () => {
    const outcome = read(
      document({
        inputs: { "pkg/a.py": H1, "pkg/d.py": H1 },
        findings: [finding("gone", ["pkg/a.py", "pkg/d.py"])],
      }),
    );

    expect(outcome?.status === "read" && outcome.hidden).toHaveLength(1);
  });

  it("hides every finding when tests differ from the current tests hash", () => {
    const value = document({
      inputs: { "pkg/a.py": H1 },
      tests: "a".repeat(64),
      findings: [finding("on-a", ["pkg/a.py"])],
    });

    expect(read(value, null, "a".repeat(64))).toMatchObject({
      valid: true,
      hidden: [],
    });
    expect(read(value, null, "b".repeat(64))).toMatchObject({ valid: false });
    expect(read(value, null, null)).toMatchObject({ valid: false });
  });
});

describe("FindingsFileReading carries unmeasured_parts", () => {
  const parts = [
    { part: "duplication", reason: "switched off by the duplication setting" },
    {
      part: "complexity",
      reason: "switched off by the warnings.complexity setting",
    },
  ];

  it("unmeasured_parts round-trips through the findings file", () => {
    const outcome = read(
      document({ inputs: { "pkg/a.py": H1 }, unmeasured_parts: parts }),
    );

    expect(
      outcome?.status === "read" && outcome.document.unmeasuredParts,
    ).toEqual(parts);
  });

  it("an unmeasured_parts entry with an empty reason is refused", () => {
    const outcome = read(
      document({
        inputs: { "pkg/a.py": H1 },
        unmeasured_parts: [{ part: "duplication", reason: "" }],
      }),
    );

    expect(outcome?.status).toBe("invalid");
  });

  it("an empty unmeasured_parts array is refused", () => {
    const outcome = read(
      document({ inputs: { "pkg/a.py": H1 }, unmeasured_parts: [] }),
    );

    expect(outcome?.status).toBe("invalid");
  });
});

describe("FindingsFileReading tolerates a stored thresholds.complexity record", () => {
  const record = (kind: string) => ({
    ...finding(`thresholds:${kind}:pkg/a.py::f`, ["pkg/a.py"]),
    kind: `thresholds.${kind}`,
  });

  function readNamed(
    name: string,
    value: FindingsDocument,
    allowed: string[] = ["crap", "mutation"],
  ) {
    const file = findingsFile(ROOT, name);

    return new FindingsFileReading(
      PluginName.of("structure"),
      () => new Freshness(SCAN, null),
      {
        skip: [],
        allowed,
      },
    ).outcomes(
      readStoredFindings(
        {
          readDir: () => [{ name: `${name}.json`, kind: "file" }],
          readFile: (path: string) => {
            if (path !== file) {
              throw new Error("missing");
            }

            return JSON.stringify(value);
          },
        } as unknown as Io,
        ROOT,
      ),
    )[0];
  }

  const held = (kinds: string[], name = "thresholds") =>
    document({
      sensor: { name, version: "1" },
      inputs: { "pkg/a.py": H1 },
      findings: kinds.map(record),
    });

  it("marks a leftover thresholds file with no reported_at as unregistered", () => {
    const outcome = readNamed("thresholds", held([]));

    expect(outcome).toMatchObject({
      name: "thresholds",
      status: "unregistered",
    });
  });

  it("drops the complexity record and keeps the coverage one", () => {
    const outcome = readNamed("thresholds", held(["complexity", "coverage"]));

    expect(outcome).toMatchObject({ status: "unregistered" });
    expect(outcome).not.toHaveProperty("document");
  });

  it("reads a document of only complexity records back with none", () => {
    const outcome = readNamed("thresholds", held(["complexity"]));

    expect(outcome).toMatchObject({ status: "unregistered" });
    expect(outcome).not.toHaveProperty("document");
  });

  it("leaves another sensor's thresholds.complexity-kinded record untouched", () => {
    const outcome = readNamed("other", held(["complexity"], "other"), [
      "other",
    ]);

    expect(
      (outcome as { document: SensorFindings }).document.findings,
    ).toHaveLength(1);
  });
});

describe("a commit's results on disk", () => {
  const sha = (digit: string) => digit.repeat(40);

  function stored(commit: string, modified = false): SensorFindings {
    return {
      sensor: { name: "tally", version: "1" },
      commit,
      modified,
      settings: {},
      findings: [],
      inputs: {},
    };
  }

  function setup() {
    const root = makeTempDir("findings-files-");
    const repository = new FindingsAdapter(nodeIo());

    return { root, repository };
  }

  function commitFolders(root: string): string[] {
    const folder = join(root, ".recognizer", "cache", "commits");

    return existsSync(folder) ? readdirSync(folder).sort() : [];
  }

  function save(
    repository: FindingsAdapter,
    root: string,
    commit: string,
  ): void {
    const scope = { kind: "commit", commit } as const;

    repository.stage(RepositoryRoot.of(root), scope, stored(commit), null);
    repository.settle(
      RepositoryRoot.of(root),
      scope,
      PluginName.of("tally"),
      "complete",
    );
  }

  it("a_commit_save_writes_beside_not_over_the_working_trees", () => {
    const { root, repository } = setup();
    const commit = sha("a");

    repository.save(RepositoryRoot.of(root), stored("w".repeat(7)));
    save(repository, root, commit);

    const working = repository.readAll(RepositoryRoot.of(root));
    const commits = repository.readCommits(RepositoryRoot.of(root));

    expect(working).toHaveLength(1);
    expect(working[0]).toMatchObject({
      status: "read",
      document: { commit: "w".repeat(7) },
    });
    expect(commits).toHaveLength(1);
    expect(commits[0]?.commit).toBe(commit);
    expect(commits[0]?.stored[0]).toMatchObject({
      status: "read",
      document: { commit, modified: false },
    });
  });

  it("a_commit_must_be_a_full_lowercase_sha", () => {
    const { root, repository } = setup();

    for (const commit of ["abc1234", "A".repeat(40), "../x"]) {
      expect(() => save(repository, root, commit)).toThrow(
        /InvalidEntity|40-character/,
      );
    }

    expect(existsSync(join(root, ".recognizer"))).toBe(false);
  });

  it("retention_keeps_the_newest_twenty_commits", () => {
    const { root, repository } = setup();
    const digits = "0123456789abcdef";
    const commits = Array.from({ length: 21 }, (_, index) =>
      `${digits[index % 16]}${digits[Math.floor(index / 16)]}`.repeat(20),
    );

    commits.slice(0, 20).forEach((commit, index) => {
      save(repository, root, commit);
      const at = new Date(2026, 0, 1, 0, 0, index);

      utimesSync(join(root, ".recognizer", "cache", "commits", commit), at, at);
    });

    expect(commitFolders(root)).toHaveLength(20);

    save(repository, root, commits[20] as string);

    const kept = commitFolders(root);

    expect(kept).toHaveLength(20);
    expect(kept).not.toContain(commits[0]);
    expect(kept).toContain(commits[20]);
    expect(kept).toContain(commits[1]);
  });

  it("retention_never_touches_the_working_tree_files_or_a_folder_that_is_not_a_sha", () => {
    const { root, repository } = setup();
    const commits = join(root, ".recognizer", "cache", "commits");

    repository.save(RepositoryRoot.of(root), stored("w".repeat(7)));
    mkdirSync(join(commits, "keep-me"), { recursive: true });
    writeFileSync(join(commits, "keep-me", "note.txt"), "x");

    for (let index = 0; index < 22; index += 1) {
      save(repository, root, index.toString(16).padStart(2, "0").repeat(20));
    }

    expect(existsSync(join(commits, "keep-me", "note.txt"))).toBe(true);
    expect(repository.readAll(RepositoryRoot.of(root))).toHaveLength(1);
    expect(
      commitFolders(root).filter((name) => /^[0-9a-f]{40}$/.test(name)),
    ).toHaveLength(20);
  });

  it("an_unreadable_commit_document_is_reported_and_kept", () => {
    const { root, repository } = setup();
    const commit = sha("c");

    save(repository, root, commit);

    const file = join(
      root,
      ".recognizer",
      "cache",
      "commits",
      commit,
      "findings",
      "tally.json",
    );

    writeFileSync(file, "{not json");

    const [held] = repository.readCommits(RepositoryRoot.of(root));

    expect(held?.stored[0]).toMatchObject({ name: "tally", status: "invalid" });
    expect(existsSync(file)).toBe(true);
  });
});

describe("the adapter's findings paths and document reader", () => {
  const sha = "b".repeat(40);

  function adapterAt() {
    const root = makeTempDir("findings-paths-");

    return { root, adapter: new FindingsAdapter(nodeIo()) };
  }

  it("names the findings path per scope kind and the overlay beside it", () => {
    const { root, adapter } = adapterAt();

    expect(
      adapter.findingsPath(RepositoryRoot.of(root), PluginName.of("tally"))
        .value,
    ).toBe(join(root, ".recognizer", "cache", "findings", "tally.json"));
    expect(
      adapter.findingsPath(RepositoryRoot.of(root), PluginName.of("tally"), {
        kind: "commit",
        commit: sha,
      }).value,
    ).toBe(
      join(
        root,
        ".recognizer",
        "cache",
        "commits",
        sha,
        "findings",
        "tally.json",
      ),
    );
    expect(overlayFile(root, "tally", { kind: "working-tree" })).toBe(
      join(root, ".recognizer", "cache", "overlays", "tally.json"),
    );
    expect(
      () =>
        adapter.findingsPath(RepositoryRoot.of(root), PluginName.of("tally"), {
          kind: "commit",
          commit: "abc",
        }).value,
    ).toThrow();
  });

  it("returns the working-tree document and throws for a missing or non-schema file", () => {
    const { root, adapter } = adapterAt();
    const document: SensorFindings = {
      sensor: { name: "tally", version: "1" },
      commit: "c0ffee1",
      modified: false,
      settings: {},
      findings: [],
    };

    expect(() =>
      adapter.readDocument(RepositoryRoot.of(root), PluginName.of("tally")),
    ).toThrow();

    adapter.save(RepositoryRoot.of(root), document);

    expect(
      adapter.readDocument(RepositoryRoot.of(root), PluginName.of("tally")),
    ).toMatchObject({
      sensor: { name: "tally" },
      commit: "c0ffee1",
    });

    writeFileSync(
      adapter.findingsPath(RepositoryRoot.of(root), PluginName.of("tally"))
        .value,
      '{"not":"findings"}',
    );

    expect(() =>
      adapter.readDocument(RepositoryRoot.of(root), PluginName.of("tally")),
    ).toThrow();
  });

  it("reads a missing measured or structure document as absent", () => {
    const { root, adapter } = adapterAt();

    expect(
      adapter.measuredOf(RepositoryRoot.of(root), PluginName.of("tally")),
    ).toBeNull();
    expect(adapter.readStructure(RepositoryRoot.of(root))).toBeNull();
  });

  it.each([
    ["is not JSON", "{ not json"],
    ["is not findings", '{"not":"findings"}'],
  ])(
    "fails naming a measured or structure document that %s and leaves it in place",
    (_title, text) => {
      const { root, adapter } = adapterAt();
      const tally = adapter.findingsPath(
        RepositoryRoot.of(root),
        PluginName.of("tally"),
      ).value;
      const structure = adapter.findingsPath(
        RepositoryRoot.of(root),
        PluginName.of("structure"),
      ).value;

      mkdirSync(join(tally, ".."), { recursive: true });
      writeFileSync(tally, text);
      writeFileSync(structure, text);

      expect(() =>
        adapter.measuredOf(RepositoryRoot.of(root), PluginName.of("tally")),
      ).toThrow(`${tally} is not a findings document`);
      expect(() => adapter.readStructure(RepositoryRoot.of(root))).toThrow(
        `${structure} is not a findings document`,
      );
      expect(readFileSync(tally, "utf8")).toBe(text);
      expect(readFileSync(structure, "utf8")).toBe(text);
    },
  );

  it("agrees with the fake repository on the path strings", () => {
    const { adapter } = adapterAt();
    const fake = new FakeFindingsRepository();
    const commit = { kind: "commit", commit: sha } as const;

    expect(
      fake.findingsPath(RepositoryRoot.of("/r"), PluginName.of("tally")).value,
    ).toBe(
      adapter.findingsPath(RepositoryRoot.of("/r"), PluginName.of("tally"))
        .value,
    );
    expect(
      fake.findingsPath(RepositoryRoot.of("/r"), PluginName.of("tally"), commit)
        .value,
    ).toBe(
      adapter.findingsPath(
        RepositoryRoot.of("/r"),
        PluginName.of("tally"),
        commit,
      ).value,
    );
  });
});

describe("promote", () => {
  const sha = "c".repeat(40);
  const other = "d".repeat(40);
  const treeScope: RunScope = { kind: "working-tree" };
  const commitScope: RunScope = { kind: "commit", commit: sha };

  type Extras = Record<string, unknown>;

  interface Row {
    title: string;
    staged: Extras | "invalid-json" | null;
    stagedCommit?: string;
    stored?: Extras | "invalid" | null;
    storedCommit?: string;
    stagedOverlay?: boolean;
    scope?: RunScope;
    outcome: "promoted" | "discarded" | "absent" | "fails";
    keepsStored: boolean;
  }

  const checkpoint = (measured: number): Extras => ({
    partial: { measured, total: 20 },
  });
  const complete = (measured: number): Extras => ({
    counts: { measured, total: measured },
  });

  const rows: Row[] = [
    {
      title: "a checkpoint measuring more than the complete output replaces it",
      staged: checkpoint(12),
      stored: complete(10),
      stagedOverlay: true,
      outcome: "promoted",
      keepsStored: false,
    },
    {
      title:
        "a checkpoint measuring less than the complete output is discarded",
      staged: checkpoint(9),
      stored: complete(10),
      stagedOverlay: true,
      outcome: "discarded",
      keepsStored: true,
    },
    {
      title: "a checkpoint measuring exactly as much replaces the output",
      staged: checkpoint(10),
      stored: complete(10),
      outcome: "promoted",
      keepsStored: false,
    },
    {
      title: "no staged file is absent and a stray staged overlay is removed",
      staged: null,
      stored: complete(10),
      stagedOverlay: true,
      outcome: "absent",
      keepsStored: true,
    },
    {
      title: "a staged complete document is discarded",
      staged: complete(30),
      stored: complete(10),
      outcome: "discarded",
      keepsStored: true,
    },
    {
      title: "a staged checkpoint for another commit is discarded",
      staged: checkpoint(30),
      stagedCommit: other,
      stored: complete(10),
      outcome: "discarded",
      keepsStored: true,
    },
    {
      title: "a staged file that is not valid JSON is discarded",
      staged: "invalid-json",
      stored: complete(10),
      outcome: "discarded",
      keepsStored: true,
    },
    {
      title:
        "a stored file that is not valid findings fails the promote and is kept",
      staged: checkpoint(1),
      stored: "invalid",
      outcome: "fails",
      keepsStored: true,
    },
    {
      title: "a stored checkpoint is replaced by a smaller checkpoint",
      staged: checkpoint(0),
      stored: checkpoint(5),
      outcome: "promoted",
      keepsStored: false,
    },
    {
      title: "a complete output of another commit that measured more is kept",
      staged: checkpoint(1),
      stored: complete(10),
      storedCommit: other,
      outcome: "discarded",
      keepsStored: true,
    },
    {
      title: "a commit scope promotes under its commit folder",
      staged: checkpoint(12),
      stored: complete(10),
      stagedOverlay: true,
      scope: commitScope,
      outcome: "promoted",
      keepsStored: false,
    },
  ];

  const raw = (extras: Extras, commit: string): FindingsDocument =>
    document({ commit, ...extras } as Partial<FindingsDocument>);

  const fakeDocument = (extras: Extras, commit: string): SensorFindings => {
    const { findings_version: _version, ...facts } = raw(extras, commit);

    return facts as unknown as SensorFindings;
  };

  for (const row of rows) {
    const scope = row.scope ?? treeScope;
    const stagedCommit = row.stagedCommit ?? sha;
    const storedCommit = row.storedCommit ?? sha;

    it(`${row.title} (real adapter)`, () => {
      const root = makeTempDir("findings-promote-");
      const adapter = new FindingsAdapter(nodeIo());
      const path = adapter.findingsPath(
        RepositoryRoot.of(root),
        PluginName.of("duplication"),
        scope,
      ).value;
      const overlay = overlayFile(root, "duplication", scope);

      mkdirSync(join(path, ".."), { recursive: true });
      mkdirSync(join(overlay, ".."), { recursive: true });

      if (row.stored === "invalid") {
        writeFileSync(path, '{"not":"findings"}');
      } else if (row.stored !== null && row.stored !== undefined) {
        writeFileSync(path, JSON.stringify(raw(row.stored, storedCommit)));
        writeFileSync(overlay, "stored overlay");
      }

      const storedBytes = existsSync(path) ? readFileSync(path, "utf8") : null;

      if (row.keepsStored) {
        expect(storedBytes).not.toBeNull();
      }

      let stagedBytes: string | null = null;

      if (row.staged === "invalid-json") {
        stagedBytes = "{not json";
      } else if (row.staged !== null) {
        stagedBytes = JSON.stringify(raw(row.staged, stagedCommit));
      }

      if (stagedBytes !== null) {
        writeFileSync(`${path}.tmp`, stagedBytes);
      }

      if (row.stagedOverlay === true) {
        writeFileSync(`${overlay}.tmp`, "staged overlay");
      }

      const promote = () =>
        adapter.promote(
          RepositoryRoot.of(root),
          scope,
          PluginName.of("duplication"),
          DocumentCommit.of(sha),
        );

      if (row.outcome === "fails") {
        expect(promote).toThrow(`${path} is not a findings document`);
      } else {
        expect(promote()).toBe(row.outcome);
        expect(existsSync(`${path}.tmp`)).toBe(false);
        expect(existsSync(`${overlay}.tmp`)).toBe(false);
      }

      if (row.keepsStored) {
        expect(readFileSync(path, "utf8")).toBe(storedBytes);
      } else {
        expect(readFileSync(path, "utf8")).toBe(stagedBytes);
      }

      if (row.outcome === "promoted" && row.stagedOverlay === true) {
        expect(readFileSync(overlay, "utf8")).toBe("staged overlay");
      }
    });

    it(`${row.title} (fake repository)`, () => {
      if (row.staged === "invalid-json") {
        return;
      }

      const fake = new FakeFindingsRepository();
      const heldStored: SensorFindings | null =
        row.stored === null ||
        row.stored === undefined ||
        row.stored === "invalid"
          ? null
          : fakeDocument(row.stored, storedCommit);

      if (row.stored === "invalid") {
        fake.invalidate("duplication");
      }

      if (heldStored !== null) {
        const stored = {
          name: "duplication",
          status: "read",
          document: heldStored,
        } as const;

        if (scope.kind === "commit") {
          fake.holdCommit(scope.commit, stored);
        } else {
          fake.stored.set("duplication", stored);
        }
      }

      if (row.staged !== null) {
        fake.stage(
          RepositoryRoot.of(ROOT),
          scope,
          fakeDocument(row.staged, stagedCommit),
          row.stagedOverlay === true ? ({ findings: [] } as never) : null,
        );
      }

      const held = (): SensorFindings | null => {
        const entry =
          scope.kind === "commit"
            ? fake.commits.get(scope.commit)?.stored.get("duplication")
            : fake.stored.get("duplication");

        return entry?.status === "read" ? entry.document : null;
      };
      const before = held();

      const promote = () =>
        fake.promote(
          RepositoryRoot.of(ROOT),
          scope,
          PluginName.of("duplication"),
          DocumentCommit.of(sha),
        );

      if (row.outcome === "fails") {
        expect(promote).toThrow("duplication is not a findings document");
      } else {
        expect(promote()).toBe(row.outcome);
        expect(fake.staged.size).toBe(0);
      }

      if (row.keepsStored) {
        expect(held()).toBe(before);
      } else {
        expect(held()).toEqual(
          fakeDocument(row.staged as Extras, stagedCommit),
        );
      }
    });
  }
});

describe("settle agrees with promote", () => {
  const sha = "c".repeat(40);
  const scope: RunScope = { kind: "working-tree" };

  type Extras = Record<string, unknown>;

  const partial = (measured: number): Extras => ({
    partial: { measured, total: 20 },
  });
  const stopped = (measured: number): Extras => ({
    stopped: { measured, total: 20 },
  });
  const complete = (measured: number): Extras => ({
    counts: { measured, total: measured },
  });

  const raw = (extras: Extras): FindingsDocument =>
    document({ commit: sha, ...extras } as Partial<FindingsDocument>);

  const fakeDocument = (extras: Extras): SensorFindings => {
    const { findings_version: _version, ...facts } = raw(extras);

    return facts as unknown as SensorFindings;
  };

  interface Row {
    title: string;
    stored: Extras | null;
    staged: Extras;
    replaced: boolean;
    fake: boolean;
  }

  const rows: Row[] = [
    {
      title: "a stored partial output is replaced by a smaller partial one",
      stored: partial(5),
      staged: partial(0),
      replaced: true,
      fake: true,
    },
    {
      title: "a stored stopped output is replaced by a smaller partial one",
      stored: stopped(5),
      staged: partial(0),
      replaced: true,
      fake: false,
    },
    {
      title: "a stored partial output is replaced by a smaller stopped one",
      stored: partial(5),
      staged: stopped(0),
      replaced: true,
      fake: false,
    },
    {
      title:
        "a stored complete output that measured more is kept over a partial",
      stored: complete(10),
      staged: partial(9),
      replaced: false,
      fake: true,
    },
    {
      title:
        "a stored complete output that measured more is kept over a stopped",
      stored: complete(10),
      staged: stopped(9),
      replaced: false,
      fake: false,
    },
    {
      title:
        "a partial output measuring exactly as much replaces a complete one",
      stored: complete(10),
      staged: partial(10),
      replaced: true,
      fake: true,
    },
    {
      title: "a partial output with no stored file is stored",
      stored: null,
      staged: partial(3),
      replaced: true,
      fake: false,
    },
  ];

  for (const row of rows) {
    it(`${row.title} (real adapter)`, () => {
      const run = (verb: "settle" | "promote") => {
        const root = makeTempDir(`findings-${verb}-`);
        const adapter = new FindingsAdapter(nodeIo());
        const path = adapter.findingsPath(
          RepositoryRoot.of(root),
          PluginName.of("duplication"),
          scope,
        ).value;

        mkdirSync(join(path, ".."), { recursive: true });

        if (row.stored !== null) {
          writeFileSync(path, JSON.stringify(raw(row.stored)));
        }

        const storedBytes = existsSync(path)
          ? readFileSync(path, "utf8")
          : null;

        if (!row.replaced) {
          expect(storedBytes).not.toBeNull();
        }

        const stagedBytes = JSON.stringify(raw(row.staged));

        writeFileSync(`${path}.tmp`, stagedBytes);

        const outcome =
          verb === "settle"
            ? adapter.settle(
                RepositoryRoot.of(root),
                scope,
                PluginName.of("duplication"),
                "checkpoint",
              )
            : adapter.promote(
                RepositoryRoot.of(root),
                scope,
                PluginName.of("duplication"),
                DocumentCommit.of(sha),
              );

        expect(existsSync(`${path}.tmp`)).toBe(false);

        const after = readFileSync(path, "utf8");

        expect(after).toBe(row.replaced ? stagedBytes : storedBytes);

        return { outcome, after };
      };

      const settled = run("settle");
      const promoted = run("promote");

      expect(settled.outcome).toBe(row.replaced ? "replaced" : "kept");
      expect(promoted.outcome).toBe(row.replaced ? "promoted" : "discarded");
      expect(settled.after).toBe(promoted.after);
    });

    if (row.fake) {
      it(`${row.title} (fake repository)`, () => {
        const fake = new FakeFindingsRepository();
        const before = row.stored === null ? null : fakeDocument(row.stored);

        if (before !== null) {
          fake.stored.set("duplication", {
            name: "duplication",
            status: "read",
            document: before,
          });
        }

        fake.stage(
          RepositoryRoot.of(ROOT),
          scope,
          fakeDocument(row.staged),
          null,
        );

        expect(
          fake.settle(
            RepositoryRoot.of(ROOT),
            scope,
            PluginName.of("duplication"),
            "checkpoint",
          ),
        ).toBe(row.replaced ? "replaced" : "kept");

        const entry = fake.stored.get("duplication");
        const held = entry?.status === "read" ? entry.document : null;

        if (row.replaced) {
          expect(held).toEqual(fakeDocument(row.staged));
        } else {
          expect(held).toBe(before);
        }
      });
    }
  }

  it("a complete ending replaces a stored complete output that measured more", () => {
    const root = makeTempDir("findings-settle-complete-");
    const adapter = new FindingsAdapter(nodeIo());
    const path = adapter.findingsPath(
      RepositoryRoot.of(root),
      PluginName.of("duplication"),
      scope,
    ).value;

    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, JSON.stringify(raw(complete(10))));

    const stagedBytes = JSON.stringify(raw(complete(9)));

    writeFileSync(`${path}.tmp`, stagedBytes);

    expect(
      adapter.settle(
        RepositoryRoot.of(root),
        scope,
        PluginName.of("duplication"),
        "complete",
      ),
    ).toBe("replaced");
    expect(readFileSync(path, "utf8")).toBe(stagedBytes);
  });
});

describe("settle validates its staged file", () => {
  const sha = "c".repeat(40);
  const tree: RunScope = { kind: "working-tree" };

  const raw = (extras: Record<string, unknown>): string =>
    JSON.stringify(
      document({ commit: sha, ...extras } as Partial<FindingsDocument>),
    );
  const complete = (measured: number) => ({ counts: { measured, total: 10 } });
  const partial = (measured: number) => ({ partial: { measured, total: 20 } });

  function seed(scope: RunScope, stored: string, staged: string) {
    const root = makeTempDir("findings-settle-lenient-");
    const adapter = new FindingsAdapter(nodeIo());
    const path = adapter.findingsPath(
      RepositoryRoot.of(root),
      PluginName.of("duplication"),
      scope,
    ).value;

    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, stored);
    writeFileSync(`${path}.tmp`, staged);

    expect(existsSync(path)).toBe(true);

    return { root, adapter, path };
  }

  for (const ending of ["checkpoint", "complete"] as const) {
    it(`a staged file that is not JSON is discarded and keeps a stored complete output on a ${ending} ending`, () => {
      const stored = raw(complete(10));
      const { root, adapter, path } = seed(tree, stored, "not json");

      expect(
        adapter.settle(
          RepositoryRoot.of(root),
          tree,
          PluginName.of("duplication"),
          ending,
        ),
      ).toBe("kept");
      expect(readFileSync(path, "utf8")).toBe(stored);
      expect(existsSync(`${path}.tmp`)).toBe(false);
    });

    it(`a staged document that is not findings is discarded and keeps a stored complete output on a ${ending} ending`, () => {
      const stored = raw(complete(10));
      const { root, adapter, path } = seed(tree, stored, '{"not":"findings"}');

      expect(
        adapter.settle(
          RepositoryRoot.of(root),
          tree,
          PluginName.of("duplication"),
          ending,
        ),
      ).toBe("kept");
      expect(readFileSync(path, "utf8")).toBe(stored);
      expect(existsSync(`${path}.tmp`)).toBe(false);
    });
  }

  it("a checkpoint ending fails naming a stored output that is not JSON and leaves it in place", () => {
    const { root, adapter, path } = seed(tree, "not json", raw(partial(3)));

    expect(() =>
      adapter.settle(
        RepositoryRoot.of(root),
        tree,
        PluginName.of("duplication"),
        "checkpoint",
      ),
    ).toThrow(`${path} is not a findings document`);
    expect(readFileSync(path, "utf8")).toBe("not json");
  });

  it("a complete ending replaces a stored output that is not JSON", () => {
    const staged = raw(complete(3));
    const { root, adapter, path } = seed(tree, "not json", staged);

    expect(
      adapter.settle(
        RepositoryRoot.of(root),
        tree,
        PluginName.of("duplication"),
        "complete",
      ),
    ).toBe("replaced");
    expect(readFileSync(path, "utf8")).toBe(staged);
  });

  it("a staged complete document replaces a stored partial output", () => {
    const staged = raw(complete(3));
    const { root, adapter, path } = seed(tree, raw(partial(5)), staged);

    expect(
      adapter.settle(
        RepositoryRoot.of(root),
        tree,
        PluginName.of("duplication"),
        "checkpoint",
      ),
    ).toBe("replaced");
    expect(readFileSync(path, "utf8")).toBe(staged);
  });

  it("a staged overlay is moved over the stored overlay on a replace", () => {
    const { root, adapter, path } = seed(
      tree,
      raw(complete(10)),
      raw(complete(10)),
    );
    const overlay = overlayFile(root, "duplication", tree);

    mkdirSync(join(overlay, ".."), { recursive: true });
    writeFileSync(overlay, "old");
    writeFileSync(`${overlay}.tmp`, "new");

    adapter.settle(
      RepositoryRoot.of(root),
      tree,
      PluginName.of("duplication"),
      "checkpoint",
    );

    expect(readFileSync(overlay, "utf8")).toBe("new");
    expect(existsSync(`${overlay}.tmp`)).toBe(false);
    expect(existsSync(path)).toBe(true);
  });

  it("a kept settle removes the staged overlay and does not prune", () => {
    const scope: RunScope = { kind: "commit", commit: sha };
    const { root, adapter, path } = seed(
      scope,
      raw(complete(10)),
      raw(partial(9)),
    );
    const overlay = overlayFile(root, "duplication", scope);
    const commits = join(root, ".recognizer", "cache", "commits");

    mkdirSync(join(overlay, ".."), { recursive: true });
    writeFileSync(`${overlay}.tmp`, "new");

    Array.from({ length: 20 }, (_, index) =>
      `${"0123456789abcdef"[index % 16]}${"0123456789abcdef"[Math.floor(index / 16)]}`.repeat(
        20,
      ),
    ).forEach((commit, index) => {
      mkdirSync(join(commits, commit), { recursive: true });
      const at = new Date(2026, 0, 1, 0, 0, index);

      utimesSync(join(commits, commit), at, at);
    });

    expect(readdirSync(commits)).toHaveLength(21);
    expect(
      adapter.settle(
        RepositoryRoot.of(root),
        scope,
        PluginName.of("duplication"),
        "checkpoint",
      ),
    ).toBe("kept");
    expect(existsSync(`${overlay}.tmp`)).toBe(false);
    expect(existsSync(path)).toBe(true);
    expect(readdirSync(commits)).toHaveLength(21);

    writeFileSync(`${path}.tmp`, raw(partial(12)));

    expect(
      adapter.settle(
        RepositoryRoot.of(root),
        scope,
        PluginName.of("duplication"),
        "checkpoint",
      ),
    ).toBe("replaced");
    expect(readdirSync(commits)).toHaveLength(20);
  });
});

it("modifiedMs agrees between the adapter and the fake", () => {
  const file = findingsFile(ROOT, "structure");
  const times = new Map<string, number>([[file, 1234.9]]);

  const adapter = new FindingsAdapter({
    modified: (path: string) => times.get(path) ?? null,
  } as unknown as Io);
  const bare = new FindingsAdapter({} as unknown as Io);
  const fake = new FakeFindingsRepository();

  fake.stamp("structure", 1234.9);

  expect(
    adapter.modifiedMs(RepositoryRoot.of(ROOT), PluginName.of("structure")),
  ).toBe(1234);
  expect(
    fake.modifiedMs(RepositoryRoot.of(ROOT), PluginName.of("structure")),
  ).toBe(1234);

  expect(
    adapter.modifiedMs(RepositoryRoot.of(ROOT), PluginName.of("absent")),
  ).toBeNull();
  expect(
    fake.modifiedMs(RepositoryRoot.of(ROOT), PluginName.of("absent")),
  ).toBeNull();

  expect(
    bare.modifiedMs(RepositoryRoot.of(ROOT), PluginName.of("structure")),
  ).toBeNull();
  expect(
    new FakeFindingsRepository().modifiedMs(
      RepositoryRoot.of(ROOT),
      PluginName.of("structure"),
    ),
  ).toBeNull();
});

describe("stored overlays on disk", () => {
  const folder = (root: string) =>
    join(root, ".recognizer", "cache", "overlays");
  const examples = (kind: "valid" | "invalid") =>
    join(REPO, "schema", "overlay-examples", kind);

  function write(root: string, name: string, text: string): void {
    mkdirSync(folder(root), { recursive: true });
    writeFileSync(join(folder(root), `${name}.json`), text);
  }

  const crap = () => readFileSync(join(examples("valid"), "crap.json"), "utf8");

  it("readOverlays_returns_the_parsed_overlay_for_a_valid_file", () => {
    const root = makeTempDir("overlays-read-");

    write(root, "crap", crap());

    const [one, ...rest] = new FindingsAdapter(nodeIo()).readOverlays(
      RepositoryRoot.of(root),
    );

    expect(rest).toEqual([]);
    expect(one?.status).toBe("read");
    expect(one?.status === "read" && one.overlay.producer.name).toBe("crap");
  });

  it("readOverlays_refuses_text_that_is_not_json_with_the_parse_message", () => {
    const root = makeTempDir("overlays-notjson-");

    write(root, "bad", "not json");

    const [one] = new FindingsAdapter(nodeIo()).readOverlays(
      RepositoryRoot.of(root),
    );

    expect(one?.status).toBe("refused");
    expect(one?.status === "refused" && one.reason).toMatch(/JSON/);
  });

  it("readOverlays_refuses_json_that_fails_validation", () => {
    const root = makeTempDir("overlays-shape-");

    write(root, "bad", '{"overlay":1}');

    const [one] = new FindingsAdapter(nodeIo()).readOverlays(
      RepositoryRoot.of(root),
    );

    expect(one?.status).toBe("refused");
    expect(one?.status === "refused" && one.reason).toMatch(/^overlay/);
  });

  it("readOverlays_returns_every_outcome_in_name_order_when_one_file_is_unreadable", () => {
    const root = makeTempDir("overlays-mixed-");

    write(root, "a-good", crap());
    write(root, "b-notjson", "not json");
    write(root, "c-shape", '{"overlay":1}');
    write(root, "d-unreadable", crap());

    const io: Io = {
      ...nodeIo(),
      readFile: (path: string) => {
        if (path.endsWith("d-unreadable.json")) {
          throw new Error("unreadable");
        }

        return nodeIo().readFile(path);
      },
    };
    const found = new FindingsAdapter(io).readOverlays(RepositoryRoot.of(root));

    expect(found.map((one) => [one.name, one.status])).toEqual([
      ["a-good", "read"],
      ["b-notjson", "refused"],
      ["c-shape", "refused"],
      ["d-unreadable", "invalid"],
    ]);
  });

  it("readOverlayDocument_accepts_every_committed_valid_example", () => {
    const files = readdirSync(examples("valid"));

    expect(files).toHaveLength(7);

    for (const file of files) {
      const text = readFileSync(join(examples("valid"), file), "utf8");

      expect(readOverlayDocument(text).producer.name).toBeTypeOf("string");
    }
  });

  it("(non-gating) readOverlays_reads_none_of_the_committed_invalid_examples", () => {
    const root = makeTempDir("overlays-invalid-");
    const files = readdirSync(examples("invalid"));

    expect(files).toHaveLength(9);

    for (const file of files) {
      write(
        root,
        file.replace(/\.json$/, ""),
        readFileSync(join(examples("invalid"), file), "utf8"),
      );
    }

    const found = new FindingsAdapter(nodeIo()).readOverlays(
      RepositoryRoot.of(root),
    );

    expect(found).toHaveLength(9);
    expect(found.filter((one) => one.status === "read")).toEqual([]);
  });
});
