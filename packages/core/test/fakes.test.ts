import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  CommitId,
  DiscoverScannersUseCase,
  type InstalledScanner,
  PluginName,
  Repository,
  RepositoryRoot,
  ScanLanguage,
} from "../src/index.js";
import { createFakes } from "./fakes/container.js";
import { FakeFindingsRepository } from "./fakes/fake-findings-repository.js";
import { FakeGit } from "./fakes/fake-git.js";
import { FakePluginLimits } from "./fakes/fake-process.js";
import { cachePath } from "./fakes/fake-structure-repository.js";
import { repositoryOf } from "./fakes/repository-of.js";

const here = dirname(fileURLToPath(import.meta.url));

describe("fakes", () => {
  it("every port except Scan and HistoricalScan has a fake", () => {
    const application = resolve(here, "../src/application");
    const ports = readdirSync(application, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) =>
        existsSync(join(application, entry.name, "ports"))
          ? readdirSync(join(application, entry.name, "ports")).map(
              (name) => `${entry.name}/ports/${name}`,
            )
          : [],
      )
      .filter((name) => name.endsWith(".ts"))
      .map((name) =>
        (name.split("/").pop() as string).replace(/(\.port)?\.ts$/, ""),
      )
      .concat(
        readdirSync(resolve(here, "../src/domain"), { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .flatMap((entry) =>
            readdirSync(resolve(here, "../src/domain", entry.name))
              .filter((name) => name.endsWith(".port.ts"))
              .map((name) => `${entry.name}/${name}`),
          )
          .filter(
            (name) =>
              ![
                "configuration/configuration-ports.port.ts",
                "configuration/json-text.port.ts",
                "configuration/setup-stop.port.ts",
                "run/live-rows.port.ts",
                "plugins/plugin-ports.port.ts",
                "run/phase-recorder.port.ts",
                "run/scan-sink.port.ts",
                "run/scan.port.ts",
                "visualisation/historical-scan.port.ts",
              ].includes(name),
          )
          .map((name) =>
            (name.split("/").pop() as string).replace(/\.port\.ts$/, ""),
          ),
      )
      .sort();
    const fakes = createFakes();
    const fakeKeys = Object.keys(fakes).sort();

    expect(ports).toEqual([
      "agent-files",
      "analysis",
      "assistant",
      "changes",
      "check-sandbox",
      "clock",
      "config-keys",
      "config-schema",
      "confirm",
      "current-tests",
      "describer",
      "digest",
      "document-validators",
      "forge",
      "git",
      "key-owners",
      "keyed-text",
      "plugin-commands",
      "plugin-manifests",
      "plugin-programs",
      "plugin-registrations",
      "plugin-templates",
      "policy-documents",
      "process",
      "process-starts",
      "programs",
      "published-languages",
      "repository-checks",
      "repository-files",
      "sample-repositories",
      "scan-lock",
      "scan-staging",
      "scanners",
      "scope-staging",
      "scratch",
      "selection-files",
      "sensor-catalog",
      "sensor-findings-files",
      "sensors",
      "sensors-in-effect",
      "setup-files",
      "setup-programs",
      "setup-scan",
      "source-files",
      "survey-plugins",
      "test-hashes",
      "test-reports",
      "windows",
      "work-tree",
    ]);
    expect(fakeKeys).toEqual(
      [
        "active",
        "agentFiles",
        "analysis",
        "appSettings",
        "assistant",
        "baseline",
        "catalog",
        "changes",
        "checkSandbox",
        "clock",
        "config",
        "configKeys",
        "configSchema",
        "currentTests",
        "confirm",
        "describer",
        "digest",
        "documentValidators",
        "files",
        "findings",
        "forge",
        "git",
        "keyOwners",
        "keyedText",
        "languages",
        "lock",
        "pluginCommands",
        "pluginManifests",
        "pluginPrograms",
        "pluginRegistrations",
        "pluginTemplates",
        "policy",
        "policyDocuments",
        "process",
        "processStarts",
        "programs",
        "recentFolders",
        "recentViews",
        "recordedScans",
        "repositoryChecks",
        "repositoryFiles",
        "responsibilities",
        "runLog",
        "sampleRepositories",
        "scanCache",
        "scanStaging",
        "scanTicks",
        "scanWindows",
        "scanners",
        "scopeStaging",
        "scratch",
        "sensorFindings",
        "sensors",
        "setupFiles",
        "setupScan",
        "setupSurveys",
        "source",
        "structure",
        "surveyPlugins",
        "testHashes",
        "testReports",
        "views",
        "windows",
        "workTree",
      ].sort(),
    );
    expect(
      readdirSync(join(here, "fakes")).filter((name) =>
        name.startsWith("fake-"),
      ),
    ).toHaveLength(fakeKeys.length);
  });

  it("the scan lock refuses a second acquire and release is idempotent", () => {
    const { lock } = createFakes();
    const first = lock.acquire(RepositoryRoot.of("/repo"), {
      sensors: [],
      describe: false,
    });

    expect(first.ok).toBe(true);
    expect(
      lock.acquire(RepositoryRoot.of("/repo"), { sensors: [], describe: false })
        .ok,
    ).toBe(false);

    if (first.ok) {
      first.lock.release();
      first.lock.release();
    }

    expect(
      lock.acquire(RepositoryRoot.of("/repo"), { sensors: [], describe: false })
        .ok,
    ).toBe(true);
  });

  it("git returns the commit it was given and the dirty flag", () => {
    const { git } = createFakes("abc123");

    expect(git.commit()).toBe("abc123");
    expect(git.dirty()).toBe(false);

    git.modified = true;

    expect(git.dirty()).toBe(true);
  });

  it("git resolves only valid refs it knows, and treats equal commits as ancestors", () => {
    const { git } = createFakes();

    git.refs.set("main", "c1");
    git.refs.set("a..b", "never");
    git.ancestors.add("c1>c2");
    git.renames.set("c1c1c1c", new Map([["a", "b"]]));

    expect(git.resolveRef(RepositoryRoot.of("/r"), "main")).toBe("c1");
    expect(git.resolveRef(RepositoryRoot.of("/r"), "a..b")).toBeNull();
    expect(git.resolveRef(RepositoryRoot.of("/r"), "unknown")).toBeNull();
    expect(git.isAncestor(RepositoryRoot.of("/r"), "c1", "c2")).toBe(true);
    expect(git.isAncestor(RepositoryRoot.of("/r"), "c1", "c1")).toBe(true);
    expect(git.isAncestor(RepositoryRoot.of("/r"), "c2", "c1")).toBe(false);
    expect(
      git
        .renamesSince(RepositoryRoot.of("/r"), CommitId.of("c1c1c1c"))
        .get("a"),
    ).toBe("b");
    expect(
      git.renamesSince(RepositoryRoot.of("/r"), CommitId.of("c9c9c9c")).size,
    ).toBe(0);
  });

  it("scanners report the counts they were told and remove nothing themselves", async () => {
    const fakes = createFakes();

    fakes.scanners.languages.set("alpha", {
      modules: 4,
      edges: 7,
      fails: false,
    });
    fakes.structure.save(
      RepositoryRoot.of("/repo"),
      ScanLanguage.of("alpha"),
      repositoryOf({}, [], "alpha"),
    );

    const scanner = new DiscoverScannersUseCase(fakes.scanners).discover()
      .scanners[0] as InstalledScanner;
    const result = await fakes.scanners.extract({
      root: RepositoryRoot.of("/repo"),
      language: "alpha",
      scanner,
      commit: "c",
      modified: false,
      limits: new FakePluginLimits(),
      onEvent: () => {},
      say: () => {},
    });

    expect(result).toMatchObject({ ok: true, modules: 4, edges: 7 });

    const invented = fakes.scanners.languages.get("alpha");

    if (invented !== undefined) {
      invented.fails = true;
    }

    await fakes.scanners.extract({
      root: RepositoryRoot.of("/repo"),
      language: "alpha",
      scanner,
      commit: "c",
      modified: false,
      limits: new FakePluginLimits(),
      onEvent: () => {},
      say: () => {},
    });

    expect(fakes.structure.scans.has(cachePath("/repo", "alpha"))).toBe(true);
  });
});

describe("the fake repositories read", () => {
  it("the_fake_repositories_read_what_they_were_given", () => {
    const { structure, findings } = createFakes();
    const python = repositoryOf({ "a.py": "ha" }, [], "python");
    const kotlin = repositoryOf({ "B.kt": "hb" }, [], "kotlin");

    structure.save(
      RepositoryRoot.of("/repo"),
      ScanLanguage.of("python"),
      python,
    );
    structure.save(
      RepositoryRoot.of("/repo"),
      ScanLanguage.of("kotlin"),
      kotlin,
    );
    findings.measured.set("/repo::crap", {
      inputs: { "a.py": "ha" },
      tests: "t",
    });
    expect(structure.read(RepositoryRoot.of("/repo"))).toEqual(
      Repository.join([kotlin, python]),
    );
    expect(structure.read(RepositoryRoot.of("/other"))).toEqual(
      Repository.join([]),
    );
    expect(
      findings.measuredOf(RepositoryRoot.of("/repo"), PluginName.of("crap")),
    ).toEqual({
      inputs: { "a.py": "ha" },
      tests: "t",
    });
    expect(
      findings.measuredOf(
        RepositoryRoot.of("/repo"),
        PluginName.of("mutation"),
      ),
    ).toBeNull();
  });

  it("the fake repositories agree with the adapters on absent data", () => {
    const { structure, findings } = createFakes();

    expect(structure.read(RepositoryRoot.of("/nowhere"))).toEqual(
      Repository.empty,
    );
    expect(
      findings.measuredOf(RepositoryRoot.of("/nowhere"), PluginName.of("crap")),
    ).toBeNull();
    expect(
      structure.discard(RepositoryRoot.of("/repo"), ScanLanguage.of("python")),
    ).toBe(false);

    structure.save(
      RepositoryRoot.of("/repo"),
      ScanLanguage.of("python"),
      repositoryOf({ "a.py": "h" }, []),
    );
    structure.save(
      RepositoryRoot.of("/repo"),
      ScanLanguage.of("kotlin"),
      repositoryOf({ "B.kt": "h" }, [], "kotlin"),
    );

    expect(
      structure.discard(RepositoryRoot.of("/repo"), ScanLanguage.of("python")),
    ).toBe(true);
    expect(structure.scans.has(cachePath("/repo", "kotlin"))).toBe(true);
    expect(
      structure.discard(RepositoryRoot.of("/repo"), ScanLanguage.of("python")),
    ).toBe(false);
  });

  it("FakeGit reports the configured dirty paths and null for a modified tree with none set", () => {
    const clean = new FakeGit("c1");
    const modified = new FakeGit("c1", true);
    const listed = new FakeGit("c1", true);

    listed.dirtyList = ["a.py"];

    expect(clean.dirtyPaths()).toEqual([]);
    expect(modified.dirtyPaths()).toBeNull();
    expect(listed.dirtyPaths()).toEqual(["a.py"]);
  });
});

describe("the fake findings repository paths and document", () => {
  const sha = "a".repeat(40);

  it("names the findings paths the adapter does", () => {
    const fake = new FakeFindingsRepository();

    expect(
      fake.findingsPath(RepositoryRoot.of("/r"), PluginName.of("tally")).value,
    ).toBe("/r/.recognizer/cache/findings/tally.json");
    expect(
      fake.findingsPath(RepositoryRoot.of("/r"), PluginName.of("tally"), {
        kind: "commit",
        commit: sha,
      }).value,
    ).toBe(`/r/.recognizer/cache/commits/${sha}/findings/tally.json`);
  });

  it("reads a held document and throws for a missing or invalid one", () => {
    const fake = new FakeFindingsRepository();
    const document = {
      sensor: { name: "tally", version: "1" },
      commit: "c",
      modified: false,
      settings: {},
      findings: [],
    };

    fake.save(RepositoryRoot.of("/r"), document);
    fake.invalidate("broken");

    expect(
      fake.readDocument(RepositoryRoot.of("/r"), PluginName.of("tally")),
    ).toBe(document);
    expect(() =>
      fake.readDocument(RepositoryRoot.of("/r"), PluginName.of("broken")),
    ).toThrow();
    expect(() =>
      fake.readDocument(RepositoryRoot.of("/r"), PluginName.of("absent")),
    ).toThrow();
  });
});
