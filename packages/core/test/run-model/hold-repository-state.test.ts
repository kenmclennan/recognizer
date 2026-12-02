import { describe, expect, it } from "vitest";
import {
  DEFAULT_STRUCTURE_SETTINGS,
  type DescriptionLines,
  type FindingEntry,
  type LanguageRule,
  NO_CHANGES,
  type Overlay,
  type PendingStart,
  type RepositoryState,
  RepositoryStateHolder,
  type RunReport,
  uncheckedKindsOf,
} from "../../src/index.js";
import {
  createFakes,
  repositoryStateDependenciesOf,
} from "../fakes/container.js";
import { FIXTURE_LANGUAGES } from "../fakes/fixture-languages.js";
import {
  fakesWith,
  findingsOf,
  holderOver,
  ROOT,
  reportedResult,
  structureOf,
} from "./support.js";

const emptyOverlay: Overlay = {
  overlay_version: 2,
  commit: "c",
  modified: false,
  producer: { name: "p", version: "1" },
  metrics: [],
  values: {},
};
const SENSORS = ["tally", "margin", "ledger"];
const SORTED = [...SENSORS].sort();

function started(name: string): RunReport {
  return { kind: "plugin-started", name, progress: null };
}

function ended(name: string): RunReport {
  return { kind: "plugin-ended", name, state: "finished" };
}

function withoutRevision(
  state: RepositoryState,
): Omit<RepositoryState, "revision"> {
  const { revision: _revision, ...rest } = state;

  return rest;
}

describe("repository state holder", () => {
  it("publishes each findings entry of a sensor manifest with its group key and every original field", () => {
    const entry: FindingEntry = {
      kind: "other.<metric>",
      group: { name: "Other", means: "m", todo: "t" },
      help: "h",
      sentence: { requires: [], parts: [] },
    };
    const fakes = fakesWith("tally");
    const invented = fakes.sensors.installed.get("tally");

    if (invented !== undefined) {
      invented.findings = [entry];
    }

    const holder = holderOver(fakes);

    holder.refresh();

    const published = holder
      .current()
      .registry.entries.find(({ name }) => name === "tally")
      ?.manifest?.findings;

    expect(published).toEqual([{ ...entry, groupKey: "kind:other" }]);
  });

  it("a long run with a plugin finishing mid-run keeps every registered plugin and every finished result", () => {
    const fakes = fakesWith(...SENSORS);
    const holder = holderOver(fakes);
    const seen: RepositoryState[] = [];

    holder.subscribe((state) => seen.push(state));
    fakes.active.start({ sensors: SENSORS, phase: "running" });
    holder.refresh();
    fakes.active.report(started("tally"));
    holder.refresh();
    fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
    fakes.active.report(ended("tally"), started("margin"));
    holder.refresh();
    fakes.active.report({
      kind: "plugin-progress",
      name: "margin",
      progress: { done: 2, total: 4, unit: "files" },
    });
    holder.refresh();

    const last = holder.current();

    expect(last.run?.plugins.map(({ state }) => state)).toEqual([
      "finished",
      "running",
      "queued",
    ]);

    let finishedAt = -1;

    seen.forEach((state, index) => {
      expect(state.registry.entries.map(({ name }) => name)).toEqual(SORTED);

      if (state.results.tally?.results.length === 1 && finishedAt === -1) {
        finishedAt = index;
      }

      if (finishedAt !== -1 && index >= finishedAt) {
        expect(state.results.tally?.results).toHaveLength(1);
      }
    });

    expect(finishedAt).toBeGreaterThan(-1);

    const order = ["queued", "running", "finished"];

    for (const name of SENSORS) {
      let rank = 0;

      for (const state of seen) {
        const now =
          state.run?.plugins.find((one) => one.name === name)?.state ??
          "queued";
        const next = order.indexOf(now);

        expect(next).toBeGreaterThanOrEqual(rank);
        rank = next;
      }
    }
  });

  it("a registered sensor whose manifest cannot be read is a failed row naming why, and the catalog failing leaves every row unflagged", () => {
    const fakes = fakesWith(...SENSORS);
    const holder = holderOver(fakes);
    const REASON = "tally manifest exited 127";

    fakes.sensors.installed.set("tally", {
      name: "tally",
      runsTests: false,
      held: false,
      display: "TALLY",
      unreadable: REASON,
    });
    holder.refresh();

    const state = holder.current();

    expect(state.rows.tally).toBe("failed");
    expect(state.rows.margin).not.toBe("failed");
    expect(
      state.registry.entries.find(({ name }) => name === "tally")?.reason,
    ).toBe(REASON);
    expect(state.unreadable).toEqual({ tally: REASON });

    fakes.catalog.failReads = true;
    holder.refresh();

    expect(holder.current().rows.margin).not.toBe("failed");
    expect(holder.current().unreadable).toEqual({});
  });

  it("a failed catalog read keeps every registered plugin", () => {
    const fakes = fakesWith(...SENSORS);
    const holder = holderOver(fakes);

    fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
    fakes.active.start({ sensors: SENSORS, phase: "running" });
    holder.refresh();

    const before = holder.current();

    fakes.catalog.failReads = true;
    holder.refresh();

    const after = holder.current();

    expect(after.revision).toBe(before.revision + 1);
    expect(after.registry.catalog.state).toBe("unreadable");
    expect(after.registry.entries.map(({ name }) => name)).toEqual(SORTED);
    expect(after.registry.entries[0]?.manifest).not.toBeNull();
    expect(after.results).toEqual(before.results);
  });

  it("a catalog read with one unreadable PATH folder keeps the earlier installed set and every registered plugin", () => {
    const fakes = fakesWith(...SENSORS);
    const holder = holderOver(fakes);

    holder.refresh();

    const before = holder.current();

    fakes.sensors.installed.delete("ledger");
    fakes.catalog.named.push("ledger");
    fakes.catalog.unreadable.push("/opt/plugins");
    holder.refresh();

    const after = holder.current();

    expect(after.registry.catalog.state).toBe("read");
    expect(after.registry).toEqual(before.registry);
    expect(after.registry.entries.map(({ name }) => name)).toEqual(SORTED);
    expect(
      after.registry.entries.every(({ manifest }) => manifest !== null),
    ).toBe(true);
  });

  it("an unreadable PATH folder on the first read leaves the catalog read when every registered plugin is found", () => {
    const fakes = fakesWith(...SENSORS);
    const holder = holderOver(fakes);

    fakes.catalog.unreadable.push("/var/run/system/bin");
    holder.refresh();

    const state = holder.current();

    expect(state.registry.catalog.state).toBe("read");
    expect(state.registry.entries.map(({ name }) => name)).toEqual(SORTED);
    expect(
      state.registry.entries.every(({ manifest }) => manifest !== null),
    ).toBe(true);
  });

  it("an unreadable PATH folder on the first read marks the catalog unreadable and keeps every registered plugin", () => {
    const fakes = fakesWith(...SENSORS);
    const holder = holderOver(fakes);

    fakes.catalog.named.push("absent");
    fakes.catalog.unreadable.push("/opt/plugins");
    holder.refresh();

    const state = holder.current();

    expect(state.registry.catalog.state).toBe("unreadable");
    expect(state.registry.entries.map(({ name }) => name)).toEqual([
      "absent",
      ...SORTED,
    ]);
  });

  it("a service restart rebuilds the same state", () => {
    const fakes = fakesWith(...SENSORS);
    const old = holderOver(fakes);

    fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
    fakes.active.start({ sensors: SENSORS, phase: "running" });
    fakes.active.report(started("tally"), ended("tally"), started("margin"));
    old.refresh();
    old.refresh();

    const restarted = holderOver(fakes);

    expect(restarted.current().revision).toBe(1);
    expect(withoutRevision(restarted.current())).toEqual(
      withoutRevision(old.current()),
    );
  });

  it("a revision is published only on change", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({ sensors: ["tally"], phase: "running" });
    holder.refresh();
    holder.refresh();

    expect(holder.current().revision).toBe(1);

    fakes.active.report(started("tally"));
    holder.refresh();

    expect(holder.current().revision).toBe(2);
  });

  it("a killed run ends stopped once", () => {
    const fakes = fakesWith("tally", "margin");
    const holder = holderOver(fakes);

    fakes.runLog.openRecord("run-1");
    fakes.active.start({ sensors: ["tally", "margin"], phase: "running" });
    fakes.active.report(started("tally"));
    fakes.active.kill();
    holder.refresh();

    const state = holder.current();

    expect(state.run?.state).toBe("stopped");
    expect(state.run?.plugins.map(({ state: one }) => one)).toEqual([
      "stopped",
      "stopped",
    ]);
    expect(fakes.runLog.settledKills).toHaveLength(1);
    expect(fakes.runLog.settledKills[0]?.running).toEqual(["tally"]);
    expect(fakes.active.settled).toEqual(["run-1"]);

    holder.refresh();
    holder.refresh();

    expect(fakes.runLog.settledKills).toHaveLength(1);
    expect(fakes.active.settled).toHaveLength(1);
    expect(fakes.runLog.records).toEqual([
      { runId: "run-1", outcome: "stopped", stopped: ["tally"] },
    ]);
  });

  it("a failed settle is retried and deletes nothing", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.runLog.openRecord("run-1");
    fakes.runLog.failSettles = 1;
    fakes.active.start({ sensors: ["tally"], phase: "running" });
    fakes.active.report(started("tally"));
    fakes.active.kill();
    holder.refresh();

    expect(holder.current().run?.state).toBe("stopped");
    expect(fakes.runLog.records).toEqual([
      { runId: "run-1", outcome: "running", stopped: [] },
    ]);
    expect(fakes.active.settled).toEqual([]);

    holder.refresh();

    expect(fakes.runLog.records).toEqual([
      { runId: "run-1", outcome: "stopped", stopped: ["tally"] },
    ]);
    expect(fakes.active.settled).toEqual(["run-1"]);
  });

  it("a marker settle that fails after the log settled does not write the log twice", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.failSettles = 1;
    fakes.active.start({ sensors: ["tally"], phase: "running" });
    fakes.active.kill();
    holder.refresh();
    holder.refresh();

    expect(fakes.runLog.settledKills).toHaveLength(1);
    expect(fakes.active.settled).toEqual(["run-1"]);
  });

  it("a change to the registered plugins republishes the registry", () => {
    const fakes = fakesWith(...SENSORS);
    const holder = holderOver(fakes);

    fakes.findings.save(ROOT, findingsOf("margin", { "a.py": "h1" }));
    holder.refresh();

    const before = holder.current();

    expect(Object.keys(before.results)).toEqual(SORTED);

    const sensor = fakes.sensors.installed.get("margin");

    fakes.sensors.installed.delete("margin");
    holder.refresh();

    const after = holder.current();

    expect(after.revision).toBeGreaterThan(before.revision);
    expect(
      after.registry.entries
        .filter(({ registered }) => registered)
        .map(({ name }) => name),
    ).toEqual(["ledger", "tally"]);
    expect(Object.keys(after.results)).toEqual(["ledger", "tally"]);
    expect(Object.keys(after.freshness)).toEqual(["ledger", "tally"]);
    expect(fakes.findings.stored.has("margin")).toBe(true);
    expect(fakes.findings.removed).toEqual([]);

    if (sensor !== undefined) {
      fakes.sensors.installed.set("margin", sensor);
    }

    holder.refresh();

    expect(holder.current().results.margin?.results).toHaveLength(1);
  });

  it("a settings error on the first read leaves every registered plugin listed with no reason", () => {
    const fakes = fakesWith(...SENSORS);

    fakes.config.failSensorConfig = "tests: suite unit needs a language";

    const state = holderOver(fakes).current();
    const rows = state.registry.entries.filter(({ registered }) => registered);

    expect(rows.map(({ name }) => name)).toEqual(SORTED);

    for (const row of rows) {
      expect(row.reason).toBeNull();
    }
  });

  it("a config that cannot be read leaves the registry as it was", () => {
    const fakes = fakesWith(...SENSORS);
    const holder = holderOver(fakes);

    holder.refresh();

    const before = holder.current();

    fakes.config.failText = true;
    holder.refresh();

    const after = holder.current();

    expect(after.registry).toEqual(before.registry);
    expect(Object.keys(after.results)).toEqual(SORTED);
  });

  it("a commit-scoped run keeps its results beside the working tree's", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));

    const saved = fakes.findings.saved.length;

    fakes.active.start({
      sensors: ["tally"],
      phase: "running",
      scope: { kind: "commit", commit: "abc123" },
    });
    holder.refresh();

    const before = holder.current().results.tally?.results[0];

    fakes.active.report(started("tally"), {
      kind: "plugin-result",
      name: "tally",
      at: { commit: "abc123", modified: false },
      result: reportedResult(),
    });
    holder.refresh();

    const results = holder.current().results.tally?.results ?? [];

    expect(results.map(({ commit }) => commit).sort()).toEqual([
      "abc123",
      "c0ffee",
    ]);
    expect(results.find(({ commit }) => commit === "c0ffee")).toEqual(before);
    expect(fakes.findings.saved).toHaveLength(saved);
  });

  it("a report that would break an invariant is dropped and counted", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({ sensors: ["tally"], phase: "running" });
    fakes.active.report(started("tally"), ended("tally"));
    holder.refresh();

    const before = holder.current();

    fakes.active.report(started("tally"));
    holder.refresh();

    const after = holder.current();

    expect(after.run).toEqual(before.run);
    expect(after.unreadableReports).toBe(before.unreadableReports + 1);

    fakes.active.report({ kind: "unreadable" });
    holder.refresh();

    expect(holder.current().unreadableReports).toBe(
      after.unreadableReports + 1,
    );
  });

  it("an unreadable marker leaves the state as it was", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({ sensors: ["tally"], phase: "running" });
    holder.refresh();

    const before = holder.current();

    fakes.active.kind = "unreadable";
    holder.refresh();

    expect(holder.current()).toEqual(before);
  });

  it("an ended run is named until the marker goes", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({ sensors: ["tally"], phase: "running" });
    fakes.active.report(started("tally"), ended("tally"));
    fakes.active.end("finished");
    holder.refresh();

    expect(holder.current().run?.state).toBe("finished");

    fakes.active.clear();
    holder.refresh();

    expect(holder.current().run).toBeNull();
  });

  it("a_responsibilities_change_publishes_a_revision", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    holder.refresh();
    holder.refresh();

    const first = holder.current();

    expect(first.planInputsDigest).not.toBe("");

    fakes.responsibilities.textHash = "changed";
    holder.refresh();

    const second = holder.current();

    expect(second.revision).toBe(first.revision + 1);
    expect(second.planInputsDigest).not.toBe(first.planInputsDigest);

    holder.refresh();

    expect(holder.current().revision).toBe(second.revision);
  });

  it("a_structure_hash_change_publishes_a_revision", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
    holder.refresh();

    const first = holder.current();

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
    holder.refresh();

    expect(holder.current().planInputsDigest).toBe(first.planInputsDigest);

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h2" }));
    holder.refresh();

    expect(holder.current().revision).toBeGreaterThan(first.revision);
    expect(holder.current().planInputsDigest).not.toBe(first.planInputsDigest);
  });

  it("a_throwing_responsibilities_read_keeps_the_last_digest", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    holder.refresh();

    const first = holder.current();

    fakes.responsibilities.hash = () => {
      throw new Error("unreadable");
    };

    expect(() => holder.refresh()).not.toThrow();
    expect(holder.current().planInputsDigest).toBe(first.planInputsDigest);
    expect(holder.current().revision).toBe(first.revision);
  });

  it("an_uncommitted_test_edit_makes_a_result_stale", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
    fakes.findings.save(
      ROOT,
      findingsOf("tally", { "a.py": "h1" }, { tests: "t1" }),
    );
    fakes.currentTests.held = "t1";
    holder.refresh();

    expect(holder.current().freshness.tally?.state).toBe("current");

    fakes.currentTests.held = "t2";
    holder.workingTreeChanged();

    expect(holder.current().freshness.tally?.state).toBe("stale");
  });

  it("a_rerun_result_replaces_the_working_trees_earlier_result_and_reads_current", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h2" }));
    fakes.findings.save(
      ROOT,
      findingsOf(
        "tally",
        { "a.py": "h1" },
        { tests: "t1", modified: true, reportedAt: undefined },
      ),
    );
    fakes.currentTests.held = "t2";
    holder.refresh();

    expect(holder.current().freshness.tally?.state).toBe("stale");

    fakes.findings.save(
      ROOT,
      findingsOf(
        "tally",
        { "a.py": "h2" },
        { tests: "t2", modified: false, reportedAt: undefined },
      ),
    );
    holder.refresh();

    expect(holder.current().results.tally?.results).toHaveLength(1);
    expect(holder.current().freshness.tally?.state).toBe("current");
  });

  it("a_commit_scoped_result_never_stands_in_for_the_working_trees_freshness", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
    fakes.findings.save(
      ROOT,
      findingsOf(
        "tally",
        { "a.py": "h1" },
        { tests: "t1", reportedAt: undefined },
      ),
    );
    fakes.currentTests.held = "t1";
    fakes.active.start({
      sensors: ["tally"],
      phase: "running",
      scope: { kind: "commit", commit: "ffffff" },
    });
    holder.refresh();
    fakes.active.report(started("tally"), {
      kind: "plugin-result",
      name: "tally",
      at: { commit: "ffffff", modified: false },
      result: reportedResult({ reportedAt: null }),
    });
    holder.refresh();

    expect(holder.current().results.tally?.results).toHaveLength(2);
    expect(holder.current().freshness.tally?.state).toBe("current");
  });

  it("a_digest_read_waits_for_its_verification_before_it_changes_what_is_published", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
    fakes.findings.save(
      ROOT,
      findingsOf("tally", { "a.py": "h1" }, { tests: "t1" }),
    );
    fakes.currentTests.held = "t1";
    holder.refresh();

    fakes.currentTests.held = "t2";
    holder.readTestsDigest();
    holder.refresh();

    expect(holder.current().freshness.tally?.state).toBe("current");

    holder.verifyTestsDigest();

    expect(holder.current().freshness.tally?.state).toBe("stale");
  });

  it("a_failed_digest_read_keeps_the_last_good_digest_and_is_retried_on_the_next_refresh", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
    fakes.findings.save(
      ROOT,
      findingsOf("tally", { "a.py": "h1" }, { tests: "t1" }),
    );
    fakes.currentTests.held = "t1";
    holder.refresh();

    expect(holder.current().freshness.tally?.state).toBe("current");

    fakes.currentTests.held = "t2";
    fakes.currentTests.failures = 1;
    holder.workingTreeChanged();

    expect(holder.current().freshness.tally?.state).toBe("current");

    holder.refresh();

    expect(holder.current().freshness.tally?.state).toBe("stale");
  });

  it("a_null_current_digest_keeps_the_held_digest", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
    fakes.findings.save(
      ROOT,
      findingsOf("tally", { "a.py": "h1" }, { tests: "t1" }),
    );
    fakes.currentTests.held = null;
    holder.refresh();

    expect(holder.current().freshness.tally?.state).toBe("current");
  });

  it("a_null_digest_after_an_edit_is_read_again_so_the_edit_still_reads_stale", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
    fakes.findings.save(
      ROOT,
      findingsOf("tally", { "a.py": "h1" }, { tests: "t1" }),
    );
    fakes.currentTests.held = "t1";
    holder.refresh();

    fakes.currentTests.held = null;
    holder.workingTreeChanged();

    expect(holder.current().freshness.tally?.state).toBe("current");

    fakes.currentTests.held = "t2";
    holder.refresh();

    expect(holder.current().freshness.tally?.state).toBe("stale");
  });

  it("an_overlay_reference_is_published_and_an_unreadable_overlay_is_kept", () => {
    const fakes = fakesWith("tally", "margin");
    const holder = holderOver(fakes);

    fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
    fakes.findings.save(ROOT, findingsOf("margin", { "a.py": "h1" }));
    fakes.findings.storedOverlays.set("tally", {
      name: "tally",
      status: "read",
      overlay: emptyOverlay,
    });
    fakes.findings.storedOverlays.set("margin", {
      name: "margin",
      status: "read",
      overlay: emptyOverlay,
    });
    holder.refresh();

    expect(holder.current().results.tally?.results[0]?.overlay).toBe(
      "overlay:tally",
    );

    fakes.findings.storedOverlays.set("margin", {
      name: "margin",
      status: "invalid",
      reason: "bad",
    });
    holder.refresh();

    const state = holder.current();

    expect(state.results.margin?.results[0]?.overlayUnreadable).toBe(true);
    expect(state.results.margin?.results[0]?.overlay).toBe("overlay:margin");
    expect(state.results.margin?.overlayUnreadable).toBe(1);
    expect(state.results.tally?.overlayUnreadable).toBe(0);
  });

  it("a_refused_overlay_is_not_counted_unreadable_and_keeps_its_reference", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
    fakes.findings.storedOverlays.set("tally", {
      name: "tally",
      status: "refused",
      reason: "overlay is wrong",
    });
    holder.refresh();

    const state = holder.current();

    expect(state.results.tally?.results[0]?.overlayUnreadable).toBe(false);
    expect(state.results.tally?.results[0]?.overlay).toBe("overlay:tally");
    expect(state.results.tally?.overlayUnreadable).toBe(0);
  });

  it("a_manifest_carries_every_field_the_app_renders", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);
    const sensor = fakes.sensors.installed.get("tally");

    expect(sensor).toBeDefined();

    holder.refresh();

    const manifest = holder.current().registry.entries[0]?.manifest;

    expect(manifest).toMatchObject({
      display: "TALLY",
      runsTests: false,
      scoped: false,
      listed: true,
      metrics: [],
      findings: [],
      settings: [],
    });
  });

  it("a_policy_config_or_baseline_change_publishes_a_revision", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    holder.refresh();
    holder.refresh();

    const first = holder.current();
    const digests = new Set([first.inputsDigest]);

    fakes.policy.heldText = "rules: []";
    holder.refresh();
    expect(holder.current().revision).toBe(first.revision + 1);
    digests.add(holder.current().inputsDigest);

    fakes.config.held = "sensors: {tally: {}}";
    holder.refresh();
    expect(holder.current().revision).toBe(first.revision + 2);
    digests.add(holder.current().inputsDigest);

    fakes.baseline.textHash = "changed";
    holder.refresh();
    expect(holder.current().revision).toBe(first.revision + 3);
    digests.add(holder.current().inputsDigest);

    holder.refresh();
    expect(holder.current().revision).toBe(first.revision + 3);
    expect(digests.size).toBe(4);
  });

  it("publishes_the_structural_analysis_and_republishes_its_limits_when_the_config_changes", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    holder.refresh();

    const first = holder.current();
    const { manifest, limits } = first.analysis;

    expect(manifest.display).toBe("Structural analysis");
    expect(manifest.listed).toBe(false);
    expect(manifest.runsTests).toBe(false);
    expect(manifest.scoped).toBe(false);
    expect(manifest.findings).toEqual([]);
    expect(manifest.settings).toEqual([]);
    expect(manifest.metrics).toEqual([
      {
        name: "complexity",
        label: "cc",
        title: "Complexity",
        help: "Cyclomatic complexity of each function.",
        type: "count",
        granularity: "member",
        bad: "high",
      },
      {
        name: "function_length",
        label: "len",
        title: "Function length",
        help: "Lines in each function's body.",
        type: "count",
        granularity: "member",
        bad: "high",
      },
      {
        name: "duplication",
        label: "dup",
        title: "Duplication",
        help: "Lines in each file repeated elsewhere.",
        type: "count",
        granularity: "module",
        bad: "high",
      },
    ]);
    expect(limits.longFunction).toBe(20);
    expect(limits.cells[0]?.value).toBe(10);

    holder.refresh();
    expect(holder.current().revision).toBe(first.revision);

    fakes.config.held = "sensors: {structure: {}}";
    fakes.config.settings = {
      ...DEFAULT_STRUCTURE_SETTINGS,
      complexity_limit: 15,
      long_function_limit: 30,
    };
    holder.refresh();

    expect(holder.current().revision).toBe(first.revision + 1);
    expect(holder.current().analysis.limits.longFunction).toBe(30);
    expect(holder.current().analysis.limits.cells[0]?.value).toBe(15);
    expect(holder.current().analysis.manifest).toEqual(manifest);

    holder.refresh();
    expect(holder.current().revision).toBe(first.revision + 1);
  });

  it("publishes_the_unchecked_rule_kinds_without_counting_a_quiet_refresh_as_a_change", () => {
    const holder = holderOver(fakesWith("tally"));

    holder.refresh();

    const first = holder.current();

    expect(first.analysis.unchecked).toEqual([
      "test-file",
      "supertype",
      "private-import",
    ]);

    holder.refresh();

    expect(holder.current().revision).toBe(first.revision);
  });

  it("publishes_the_metrics_the_stored_structure_document_did_not_measure", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);
    const measured = {
      duplication: { threshold: 1 },
      complexity_limit: 10,
    };

    fakes.findings.save(
      ROOT,
      findingsOf("structure", {}, { settings: { complexity_limit: 10 } }),
    );
    holder.refresh();

    expect(holder.current().analysis.unmeasured).toEqual(["duplication"]);

    const before = holder.current().revision;

    fakes.findings.save(
      ROOT,
      findingsOf("structure", {}, { settings: measured }),
    );
    holder.refresh();

    expect(holder.current().analysis.unmeasured).toEqual([]);
    expect(holder.current().revision).toBe(before + 1);

    holder.refresh();

    expect(holder.current().revision).toBe(before + 1);

    fakes.findings.invalidate("structure");
    holder.refresh();

    expect(holder.current().analysis.unmeasured).toEqual([]);

    fakes.findings.save(ROOT, findingsOf("structure", {}));
    holder.refresh();

    expect(holder.current().analysis.unmeasured).toEqual([
      "duplication",
      "complexity",
    ]);

    fakes.config.held = "sensors:\n  structure: off\n";
    fakes.config.settings = "off";
    holder.refresh();

    expect(holder.current().analysis.unmeasured).toEqual([]);
  });

  it("publishes_the_structure_status_from_the_held_settings_and_document", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    expect(holder.current().analysis.status).toEqual({ status: "not run" });

    fakes.findings.save(ROOT, findingsOf("structure", {}));
    holder.refresh();

    const ran = holder.current();

    expect(ran.analysis.status).toMatchObject({
      status: "ran",
      commit: "c0ffee",
    });

    holder.refresh();

    expect(holder.current().revision).toBe(ran.revision);

    fakes.findings.save(ROOT, findingsOf("structure", {}, { commit: "beef" }));
    holder.refresh();

    expect(holder.current().analysis.status).toMatchObject({
      status: "ran",
      commit: "beef",
    });
    expect(holder.current().revision).toBe(ran.revision + 1);

    fakes.findings.invalidate("structure");
    holder.refresh();

    expect(holder.current().analysis.status).toEqual({ status: "not run" });

    fakes.findings.save(ROOT, findingsOf("structure", {}));
    fakes.config.held = "sensors:\n  structure: off\n";
    fakes.config.settings = "off";
    holder.refresh();

    expect(holder.current().analysis.status).toEqual({ status: "off" });
  });

  it("a registered structure sensor holds one row, lists once in the registry and keeps the analysis row's document", () => {
    const fakes = fakesWith("tally", "structure");
    const holder = holderOver(fakes);

    fakes.findings.save(ROOT, findingsOf("structure", {}));
    holder.refresh();

    const state = holder.current();
    const entries = state.registry.entries.filter(
      ({ name }) => name === "structure",
    );

    expect(state.analysis.status).toMatchObject({ status: "ran" });
    expect(state.rows.structure).toBe("ran");
    expect(entries).toHaveLength(1);
    expect(entries[0]?.registered).toBe(true);
  });

  it("a registered structure sensor's stored findings are held as results and freshness like any sensor's", () => {
    const fakes = fakesWith("tally", "structure");
    const holder = holderOver(fakes);

    fakes.findings.save(ROOT, findingsOf("structure", { "a.py": "h1" }));
    holder.refresh();

    const state = holder.current();

    expect(state.results.structure?.results).toHaveLength(1);
    expect(state.results.structure?.results[0]?.reportedAt).toBe(
      "2026-11-24T10:01:00.000Z",
    );
    expect(state.freshness).toHaveProperty("structure");
  });

  it("a_ran_structure_status_carries_the_files_modified_time", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    holder.refresh();

    expect(holder.current().analysis.status).toEqual({ status: "not run" });

    fakes.findings.stamp("structure", 1234);
    fakes.findings.save(ROOT, findingsOf("structure", {}));
    holder.refresh();

    const first = holder.current();

    expect(first.analysis.status).toMatchObject({
      status: "ran",
      modifiedMs: 1234,
    });

    fakes.findings.stamp("structure", 5678);
    holder.refresh();

    expect(holder.current().analysis.status).toMatchObject({
      status: "ran",
      modifiedMs: 5678,
    });
    expect(holder.current().revision).toBe(first.revision + 1);

    holder.refresh();

    expect(holder.current().revision).toBe(first.revision + 1);
  });

  it("an_unstamped_structure_file_publishes_a_null_modified_time", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.findings.save(ROOT, findingsOf("structure", {}));
    holder.refresh();

    expect(holder.current().analysis.status).toMatchObject({
      status: "ran",
      modifiedMs: null,
    });

    fakes.findings.stamp("structure", 99);
    fakes.findings.modifiedMs = () => {
      throw new Error("stat failed");
    };
    holder.refresh();

    expect(holder.current().analysis.status).toMatchObject({
      status: "ran",
      modifiedMs: null,
    });
  });

  it("an_invalid_structure_file_carries_no_modified_time", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.findings.stamp("structure", 1234);
    fakes.findings.invalidate("structure");
    holder.refresh();

    expect(holder.current().analysis.status).toEqual({ status: "not run" });
    expect(holder.current().rows.structure).toBe("failed");

    fakes.findings.save(ROOT, findingsOf("structure", {}));
    holder.refresh();

    expect(holder.current().analysis.status).toMatchObject({
      status: "ran",
      modifiedMs: 1234,
    });
  });

  it("judges_the_structure_sensor_on_defaults_when_the_config_cannot_be_parsed", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.config.held = "sensors:\n  structure: off\n";
    fakes.config.settings = "off";
    holder.refresh();

    expect(holder.current().analysis.status).toEqual({ status: "off" });

    fakes.config.held = "sensors: [";
    fakes.config.failSettings = true;
    holder.refresh();

    expect(holder.current().analysis.status).toEqual({ status: "not run" });

    fakes.config.failSettings = false;
    fakes.config.held = "sensors:\n  structure: off\n# again\n";
    holder.refresh();

    expect(holder.current().analysis.status).toEqual({ status: "off" });
  });

  it("a_stage_and_estimate_reach_the_snapshot", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({ sensors: ["tally"], phase: "running" });
    fakes.active.report(
      started("tally"),
      {
        kind: "plugin-stage",
        name: "tally",
        stage: { name: "Coverage run", index: 1, of: 2 },
      },
      { kind: "plugin-estimate", name: "tally", estimateMs: 7_200_000 },
    );
    holder.refresh();

    const plugin = holder.current().run?.plugins[0];

    expect(plugin?.stage).toEqual({ name: "Coverage run", index: 1, of: 2 });
    expect(plugin?.estimateMs).toBe(7_200_000);
  });

  it("an_estimate_survives_a_stage_change", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({ sensors: ["tally"], phase: "running" });
    fakes.active.report(
      started("tally"),
      {
        kind: "plugin-stage",
        name: "tally",
        stage: { name: "one", index: 1, of: 2 },
      },
      { kind: "plugin-estimate", name: "tally", estimateMs: 10_800_000 },
    );
    holder.refresh();
    fakes.active.report({
      kind: "plugin-stage",
      name: "tally",
      stage: { name: "two", index: 2, of: 2 },
    });
    holder.refresh();

    const plugin = holder.current().run?.plugins[0];

    expect(plugin?.stage?.index).toBe(2);
    expect(plugin?.estimateMs).toBe(10_800_000);
  });

  it("a_failed_plugin_publishes_its_failure_in_the_revision_that_ends_it", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);
    const seen: RepositoryState[] = [];

    holder.subscribe((state) => seen.push(state));
    fakes.active.start({ sensors: ["tally"], phase: "running" });
    fakes.active.report(started("tally"), {
      kind: "plugin-ended",
      name: "tally",
      state: "failed",
      failure: {
        reason: "no tests",
        diagnosis: { code: "no-tests", line: "none ran" },
      },
    });
    holder.refresh();

    const states = seen.flatMap(
      (state) => state.run?.plugins.map((one) => one) ?? [],
    );

    expect(states.some(({ state }) => state === "failed")).toBe(true);

    for (const plugin of states) {
      if (plugin.state === "failed") {
        expect(plugin.failure?.reason).toBe("no tests");
        expect(plugin.failure?.diagnosis?.code).toBe("no-tests");
      }
    }
  });

  it("a_stage_past_its_total_is_dropped_and_counted", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({ sensors: ["tally"], phase: "running" });
    fakes.active.report(started("tally"), {
      kind: "plugin-stage",
      name: "tally",
      stage: { name: "one", index: 1, of: 2 },
    });
    holder.refresh();

    const before = holder.current().unreadableReports;

    fakes.active.report({
      kind: "plugin-stage",
      name: "tally",
      stage: { name: "bad", index: 3, of: 2 },
    });
    holder.refresh();

    const plugin = holder.current().run?.plugins[0];

    expect(plugin?.stage?.name).toBe("one");
    expect(holder.current().unreadableReports).toBe(before + 1);
  });

  it("a_finished_run_never_publishes_stale_freshness_for_what_it_just_measured", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);
    const seen: RepositoryState[] = [];

    holder.subscribe((state) => seen.push(state));
    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
    fakes.active.start({ sensors: ["tally"], phase: "running" });
    holder.refresh();
    fakes.active.report(started("tally"));
    holder.refresh();
    fakes.findings.save(
      ROOT,
      findingsOf("tally", { "a.py": "h1" }, { reportedAt: undefined }),
    );
    fakes.active.report(ended("tally"));
    holder.refresh();
    fakes.active.end("finished");
    holder.refresh();

    const from = seen.findIndex((state) => state.run?.state === "finished");

    expect(from).toBeGreaterThan(-1);

    for (const state of seen.slice(from)) {
      expect(state.freshness.tally?.state).toBe("current");
    }

    const revisions = seen.map(({ revision }) => revision);

    expect(new Set(revisions).size).toBe(revisions.length);
  });

  it("a_commit_result_on_disk_is_read_into_the_result_set", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);
    const commit = "b".repeat(40);

    fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
    fakes.findings.holdCommit(commit, {
      name: "tally",
      status: "read",
      document: findingsOf("tally", { "a.py": "h2" }, { commit }),
    });
    holder.refresh();

    const results = holder.current().results.tally?.results ?? [];

    expect(results).toHaveLength(2);
    expect(
      results.map(({ commit: held, modified }) => ({ commit: held, modified })),
    ).toContainEqual({ commit, modified: false });
    expect(results.map(({ commit: held }) => held)).toContain("c0ffee");
  });

  it("a_pruned_commit_result_leaves_the_result_set", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);
    const commit = "b".repeat(40);

    fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
    fakes.findings.holdCommit(commit, {
      name: "tally",
      status: "read",
      document: findingsOf("tally", { "a.py": "h2" }, { commit }),
    });
    holder.refresh();

    expect(holder.current().results.tally?.results).toHaveLength(2);

    fakes.findings.removeCommit(ROOT, commit);
    holder.refresh();

    expect(holder.current().results.tally?.results).toHaveLength(1);
  });

  it("a_commit_document_never_changes_the_working_trees_entry", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);
    const commit = "b".repeat(40);

    fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
    holder.refresh();

    const before = holder.current().results.tally?.results ?? [];

    fakes.findings.holdCommit(commit, {
      name: "tally",
      status: "read",
      document: findingsOf("tally", { "a.py": "h9" }, { commit }),
    });
    holder.refresh();

    const working = (holder.current().results.tally?.results ?? []).filter(
      ({ commit: held }) => held === "c0ffee",
    );

    expect(working).toEqual(before);
  });

  it("an_unreadable_commit_document_is_flagged_and_kept", () => {
    const fakes = fakesWith("tally", "margin");
    const holder = holderOver(fakes);
    const commit = "b".repeat(40);

    fakes.findings.holdCommit(commit, {
      name: "tally",
      status: "invalid",
      reason: "the document is not valid",
    });
    fakes.findings.holdCommit(commit, {
      name: "margin",
      status: "read",
      document: findingsOf("margin", { "a.py": "h2" }, { commit }),
    });
    holder.refresh();

    const state = holder.current();

    expect(state.results.margin?.results).toHaveLength(1);
    expect(state.results.margin?.findingsUnreadable).toBe(0);
    expect(state.results.tally?.findingsUnreadable).toBe(1);
    expect(fakes.findings.readCommits()[0]?.stored).toHaveLength(2);
  });

  it("a read with the summary and the end together sets the log and finishes", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({ sensors: ["tally"], phase: "running" });
    fakes.active.report(started("tally"), ended("tally"), {
      kind: "logged",
      logPath: "run-1",
    });
    fakes.active.end("finished");
    holder.refresh();

    const run = holder.current().run;

    expect(run?.state).toBe("finished");
    expect(run?.logPath).toBe("run-1");
  });

  it("a summary in a later read than the end leaves the log null", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({ sensors: ["tally"], phase: "running" });
    fakes.active.report(started("tally"), ended("tally"));
    fakes.active.end("finished");
    holder.refresh();
    fakes.active.report({ kind: "logged", logPath: "run-1" });
    holder.refresh();

    const run = holder.current().run;

    expect(run?.state).toBe("finished");
    expect(run?.logPath).toBeNull();
  });

  it("a killed run ends every plugin run stopped and names only the sensors that ran", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.runLog.openRecord("run-1");
    fakes.active.start({
      sensors: ["tally"],
      describe: true,
      phase: "running",
    });
    fakes.active.report(
      { kind: "extract-planned", languages: ["python"] },
      {
        kind: "plugin-started",
        name: "python",
        progress: null,
        phase: "extract",
      },
    );
    fakes.active.kill();
    holder.refresh();

    const plugins = holder.current().run?.plugins ?? [];

    expect(plugins.map(({ phase, state }) => `${phase}:${state}`)).toEqual([
      "extract:stopped",
      "describe:stopped",
      "sense:stopped",
    ]);
    expect(fakes.runLog.settledKills[0]?.running).toEqual([]);
  });

  describe("expected planned figures", () => {
    function crapStart(): PendingStart {
      return {
        describe: false,
        sense: ["crap"],
        planned: { crap: 40_000 },
        window: null,
      };
    }

    function crapRun(startedBy: "app" | "cli", runId: string) {
      return {
        runId,
        startedBy,
        sensors: ["crap"],
        phase: "running" as const,
      };
    }

    function remainingOf(
      holder: ReturnType<typeof holderOver>,
    ): RepositoryState["run"] extends infer R
      ? R extends { remaining: infer M }
        ? M
        : never
      : never {
      return (holder.current().run as NonNullable<RepositoryState["run"]>)
        .remaining;
    }

    it("expected_figures_go_to_the_next_app_run_and_are_cleared", () => {
      const fakes = fakesWith("crap");
      const holder = holderOver(fakes);

      holder.expectStart(crapStart());
      fakes.active.start(crapRun("app", "run-1"));
      fakes.active.report(started("crap"));
      holder.refresh();

      expect(remainingOf(holder)).toEqual({ ms: 40_000, silent: [] });

      fakes.active.start(crapRun("app", "run-2"));
      fakes.active.report(started("crap"));
      holder.refresh();

      expect(holder.current().run?.id).toBe("run-2");
      expect(remainingOf(holder)).toEqual({ ms: null, silent: ["crap"] });
    });

    it("expected_figures_are_left_for_an_app_run_when_a_command_line_run_begins_first", () => {
      const fakes = fakesWith("crap");
      const holder = holderOver(fakes);

      holder.expectStart(crapStart());
      fakes.active.start(crapRun("cli", "run-1"));
      fakes.active.report(started("crap"));
      holder.refresh();

      expect(holder.current().run?.remaining).toBeNull();

      fakes.active.start(crapRun("app", "run-2"));
      fakes.active.report(started("crap"));
      holder.refresh();

      expect(holder.current().run?.id).toBe("run-2");
      expect(remainingOf(holder)).toEqual({ ms: 40_000, silent: [] });
    });

    it("clearing_the_expected_figures_gives_the_next_app_run_none", () => {
      const fakes = fakesWith("crap");
      const holder = holderOver(fakes);

      const held = crapStart();

      holder.expectStart(held);
      holder.releaseStart(held);
      fakes.active.start(crapRun("app", "run-1"));
      fakes.active.report(started("crap"));
      holder.refresh();

      expect(remainingOf(holder)).toEqual({ ms: null, silent: ["crap"] });
    });
  });
});

describe("repository state holder running work", () => {
  const START: PendingStart = {
    describe: false,
    sense: ["structure", "crap", "lint"],
    planned: null,
    window: null,
  };

  it("publishes the planned plugins as running as soon as a start is expected", () => {
    const fakes = fakesWith("crap", "lint");
    const holder = holderOver(fakes);
    const before = holder.current().revision;

    holder.expectStart(START);

    const state = holder.current();

    expect(state.work.running).toEqual(["structure", "crap", "lint"]);
    expect(state.work.started).toBeNull();
    expect(state.revision).toBeGreaterThan(before);
  });

  it("keeps running unbroken from the start request through the marker", () => {
    const fakes = fakesWith("crap", "lint");
    const holder = holderOver(fakes);
    const seen: string[][] = [];

    holder.expectStart(START);
    seen.push(holder.current().work.running);
    holder.refresh();
    seen.push(holder.current().work.running);
    fakes.active.start({
      runId: "run-1",
      startedBy: "app",
      sensors: ["structure", "crap", "lint"],
      phase: "checking",
    });
    holder.refresh();
    seen.push(holder.current().work.running);

    expect(holder.current().run?.id).toBe("run-1");

    expect(seen[0]).toEqual(["structure", "crap", "lint"]);
    expect(seen[1]).toEqual(["structure", "crap", "lint"]);
    expect(seen[2]).toEqual(["structure", "crap", "lint"]);
  });

  it("gives the start to the new run and not to an old ended app marker first read after the start", () => {
    const fakes = fakesWith("crap", "lint");

    fakes.active.start({
      runId: "old",
      startedBy: "app",
      sensors: ["crap"],
      phase: "finished",
    });

    const holder = holderOver(fakes);

    holder.expectStart(START);
    fakes.active.start({
      runId: "new",
      startedBy: "app",
      sensors: ["structure", "crap", "lint"],
      phase: "checking",
    });
    holder.refresh();

    expect(holder.current().run?.id).toBe("new");
    expect(holder.current().work.running).toEqual([
      "structure",
      "crap",
      "lint",
    ]);
  });

  it("still gives the start to the new run when the old marker was already held", () => {
    const fakes = fakesWith("crap", "lint");

    fakes.active.start({
      runId: "old",
      startedBy: "app",
      sensors: ["crap"],
      phase: "finished",
    });

    const holder = holderOver(fakes);

    holder.current();
    holder.expectStart(START);
    fakes.active.start({
      runId: "new",
      startedBy: "app",
      sensors: ["structure", "crap", "lint"],
      phase: "checking",
    });
    holder.refresh();

    expect(holder.current().run?.id).toBe("new");
    expect(holder.current().work.running).toEqual([
      "structure",
      "crap",
      "lint",
    ]);
  });

  it("clears running when the start ends without a run", () => {
    const fakes = fakesWith("crap", "lint");
    const holder = holderOver(fakes);

    holder.expectStart(START);

    const before = holder.current().revision;

    expect(holder.current().work.running).toHaveLength(3);

    holder.releaseStart(START);

    expect(holder.current().work.running).toEqual([]);
    expect(holder.current().revision).toBeGreaterThan(before);
  });

  it("reports the pending start while an ended run is still held", () => {
    const fakes = fakesWith("crap", "lint");
    const holder = holderOver(fakes);

    fakes.active.start({
      runId: "run-1",
      startedBy: "app",
      sensors: ["crap"],
      phase: "running",
    });
    fakes.active.end("finished");
    holder.refresh();

    expect(holder.current().work.running).toEqual([]);

    holder.expectStart(START);

    expect(holder.current().work.running).toEqual([
      "structure",
      "crap",
      "lint",
    ]);

    holder.releaseStart(START);

    expect(holder.current().work.running).toEqual([]);
  });

  it("moves started to the next plugin as each sense plugin ends", () => {
    const fakes = fakesWith("alpha", "beta");
    const holder = holderOver(fakes);

    fakes.active.start({
      runId: "run-1",
      startedBy: "cli",
      sensors: ["alpha", "beta"],
      phase: "running",
    });
    fakes.active.report(started("alpha"));
    holder.refresh();

    expect(holder.current().work).toEqual({
      running: ["alpha", "beta"],
      started: "alpha",
    });

    fakes.active.report(ended("alpha"), started("beta"));
    holder.refresh();

    expect(holder.current().work).toEqual({
      running: ["beta"],
      started: "beta",
    });

    fakes.active.report(ended("beta"));
    holder.refresh();

    expect(holder.current().work).toEqual({ running: [], started: null });
  });

  it("lists no structure key for a run the app did not start", () => {
    const fakes = fakesWith("crap", "lint");
    const holder = holderOver(fakes);

    fakes.active.start({
      runId: "run-1",
      startedBy: "cli",
      sensors: ["crap", "lint"],
      phase: "running",
    });
    holder.refresh();

    expect(holder.current().work.running).toEqual(["crap", "lint"]);
  });

  it("keeps structure in running only until its own plugin ends", () => {
    const fakes = fakesWith("structure", "crap");
    const holder = holderOver(fakes);

    holder.expectStart({ ...START, sense: ["structure", "crap"] });
    fakes.active.start({
      runId: "run-1",
      startedBy: "app",
      sensors: ["structure", "crap"],
      phase: "running",
    });
    fakes.active.report(started("structure"));
    holder.refresh();

    expect(holder.current().work).toEqual({
      running: ["structure", "crap"],
      started: "structure",
    });

    fakes.active.report(ended("structure"));
    holder.refresh();

    expect(holder.current().work.running).toEqual(["crap"]);
    expect(holder.current().work.started).not.toBe("structure");

    fakes.active.report(started("crap"), ended("crap"));
    holder.refresh();

    expect(holder.current().work).toEqual({ running: [], started: null });
  });

  it("lists each plugin of a mixed run as its own entry", () => {
    const fakes = fakesWith("crap", "lint", "mutation");
    const holder = holderOver(fakes);

    fakes.active.start({
      runId: "run-1",
      startedBy: "cli",
      sensors: ["crap", "lint", "mutation"],
      phase: "running",
    });
    fakes.active.report(
      started("crap"),
      ended("crap"),
      started("lint"),
      { kind: "plugin-ended", name: "lint", state: "stopped" },
      started("mutation"),
    );
    holder.refresh();

    expect(holder.current().work).toEqual({
      running: ["mutation"],
      started: "mutation",
    });
  });
});

describe("repository state holder installed facts", () => {
  const displayOf = (state: RepositoryState, name: string) =>
    state.registry.entries.find((entry) => entry.name === name)?.manifest
      ?.display;

  it("rereadInstalled picks up a manifest that changed under an unchanged name and command", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    holder.refresh();

    const first = holder.current();
    const reads = fakes.catalog.reads.length;

    expect(displayOf(first, "tally")).toBe("TALLY");

    fakes.sensors.installed.set("tally", {
      name: "tally",
      runsTests: false,
      held: false,
      display: "CHANGED",
    });
    holder.refresh();

    expect(displayOf(holder.current(), "tally")).toBe("TALLY");
    expect(fakes.catalog.reads.length).toBe(reads);

    holder.rereadInstalled();

    const after = holder.current();

    expect(displayOf(after, "tally")).toBe("CHANGED");
    expect(after.revision).toBe(first.revision + 1);
    expect(fakes.catalog.reads.length).toBe(reads + 1);
  });

  it("rereadInstalled with nothing changed publishes no new revision", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    holder.refresh();

    const before = holder.current().revision;

    holder.rereadInstalled();

    expect(holder.current().revision).toBe(before);
  });
  describe("row states", () => {
    it("a_registered_sensor_with_a_current_document_reads_ran_then_stale_when_its_inputs_differ", () => {
      const fakes = fakesWith("tally");
      const holder = holderOver(fakes);

      fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
      fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
      holder.refresh();

      const ran = holder.current();

      expect(ran.rows.tally).toBe("ran");

      holder.refresh();

      expect(holder.current().revision).toBe(ran.revision);

      fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h0" }));
      holder.refresh();

      expect(holder.current().rows.tally).toBe("stale");
      expect(holder.current().revision).toBe(ran.revision + 1);
    });

    function heldOver(names: string[], measured: Record<string, string>[]) {
      const fakes = fakesWith(...names);
      const holder = holderOver(fakes);

      fakes.structure.save(
        ROOT,
        "python",
        structureOf({ "a.py": "h1", "b.py": "h2" }),
      );
      names.forEach((name, index) => {
        fakes.findings.save(ROOT, findingsOf(name, measured[index] ?? {}));
      });
      holder.refresh();
      holder.scanAdopted();

      return holder;
    }

    it("an_edited_measured_file_turns_the_row_and_the_freshness_stale", () => {
      const holder = heldOver(["tally"], [{ "a.py": "h1" }]);
      const before = holder.current();

      expect(before.rows.tally).toBe("ran");
      expect(before.freshness.tally?.state).toBe("current");

      holder.scanChanged({
        files: [{ path: "a.py", kind: "modified" }],
        moved: null,
      });

      expect(holder.current().rows.tally).toBe("stale");
      expect(holder.current().freshness.tally?.state).toBe("stale");
      expect(holder.current().revision).toBe(before.revision + 1);
    });

    const added = (...paths: string[]) => ({
      files: paths.map((path) => ({ path, kind: "added" as const })),
      moved: null,
    });

    it("an_added_file_turns_the_row_and_the_freshness_stale", () => {
      const holder = heldOver(["tally"], [{ "a.py": "h1" }]);
      const before = holder.current();

      expect(before.rows.tally).toBe("ran");

      holder.scanChanged(added("c.py"));

      expect(holder.current().rows.tally).toBe("stale");
      expect(holder.current().freshness.tally?.state).toBe("stale");
      expect(holder.current().freshness.tally?.outOfDate).toContain("c.py");
      expect(holder.current().revision).toBe(before.revision + 1);
    });

    it("an_added_file_the_sensor_already_measured_leaves_the_row_current", () => {
      const holder = heldOver(["tally"], [{ "a.py": "h1", "c.py": "h3" }]);

      holder.scanChanged(added("c.py"));

      expect(holder.current().rows.tally).toBe("ran");
    });

    it("one_added_one_edited_and_one_other_file_are_each_handled", () => {
      const holder = heldOver(
        ["tally", "other"],
        [{ "a.py": "h1" }, { "b.py": "h2" }],
      );

      holder.scanChanged({
        files: [
          { path: "a.py", kind: "modified" },
          { path: "c.py", kind: "added" },
        ],
        moved: null,
      });

      const state = holder.current();

      expect(state.freshness.tally?.state).toBe("stale");
      expect([...(state.freshness.tally?.outOfDate ?? [])].sort()).toEqual([
        "a.py",
        "c.py",
      ]);
      expect(state.freshness.other?.state).toBe("stale");
      expect(state.freshness.other?.outOfDate).not.toContain("b.py");
      expect(state.freshness.tally?.outOfDate).not.toContain("b.py");
    });

    it("a_removed_added_file_turns_the_row_current_again", () => {
      const holder = heldOver(["tally"], [{ "a.py": "h1" }]);

      holder.scanChanged(added("c.py"));
      holder.scanChanged({ files: [], moved: null });

      expect(holder.current().rows.tally).toBe("ran");
      expect(holder.current().freshness.tally?.state).toBe("current");
    });

    it("an_unchanged_added_list_does_not_advance_the_revision", () => {
      const holder = heldOver(["tally"], [{ "a.py": "h1" }]);
      const before = holder.current().revision;

      holder.scanChanged(added("c.py"));

      const first = holder.current().revision;

      expect(first).toBe(before + 1);

      holder.scanChanged({ ...added("c.py") });

      expect(holder.current().revision).toBe(first);
    });

    it("an_added_path_sharing_a_prefix_with_a_measured_file_is_missing_not_current", () => {
      const holder = heldOver(["tally"], [{ "a.py": "h1", "c.py": "h3" }]);

      holder.scanChanged(added("c.py", "c.pyi"));

      expect(holder.current().freshness.tally?.outOfDate).toContain("c.pyi");
    });

    it("reverting_the_edit_turns_the_row_current_again", () => {
      const holder = heldOver(["tally"], [{ "a.py": "h1" }]);

      holder.scanChanged({
        files: [{ path: "a.py", kind: "modified" }],
        moved: null,
      });
      holder.scanChanged({ files: [], moved: null });

      expect(holder.current().rows.tally).toBe("ran");
      expect(holder.current().freshness.tally?.state).toBe("current");
    });

    it("a_branch_switch_alone_leaves_the_row_current", () => {
      const holder = heldOver(["tally"], [{ "a.py": "h1" }]);

      holder.scanChanged({
        files: [],
        moved: { branch: "b", commit: "abc1234" },
      });

      expect(holder.current().rows.tally).toBe("ran");
    });

    it("an_edited_file_the_sensor_did_not_measure_leaves_the_row_current", () => {
      const holder = heldOver(["tally"], [{ "a.py": "h1" }]);

      holder.scanChanged({
        files: [{ path: "b.py", kind: "modified" }],
        moved: null,
      });

      expect(holder.current().rows.tally).toBe("ran");
      expect(holder.current().freshness.tally?.state).toBe("current");
    });

    it("one_sensor_goes_stale_and_the_other_stays_current", () => {
      const holder = heldOver(
        ["tally", "other"],
        [{ "a.py": "h1" }, { "b.py": "h2" }],
      );

      holder.scanChanged({
        files: [{ path: "a.py", kind: "modified" }],
        moved: null,
      });

      expect(holder.current().rows.tally).toBe("stale");
      expect(holder.current().rows.other).toBe("ran");
    });

    it("an_unchanged_edited_list_does_not_advance_the_revision", () => {
      const holder = heldOver(["tally"], [{ "a.py": "h1" }]);
      const changes = {
        files: [{ path: "a.py", kind: "modified" as const }],
        moved: null,
      };

      holder.scanChanged(changes);

      const revision = holder.current().revision;

      holder.scanChanged({ ...changes });

      expect(holder.current().revision).toBe(revision);
    });

    it("a_finished_run_with_a_current_document_reads_ran_not_stale", () => {
      const fakes = fakesWith("tally");
      const holder = holderOver(fakes);

      fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
      fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
      fakes.active.start({ sensors: ["tally"], phase: "running" });
      fakes.active.report(started("tally"), ended("tally"));
      holder.refresh();

      expect(holder.current().rows.tally).toBe("ran");
    });

    it("a_registered_sensor_with_nothing_is_not_run_and_an_unregistered_entry_is_off", () => {
      const fakes = fakesWith("tally", "margin");
      const holder = holderOver(fakes);
      const real = fakes.catalog.sensorsInEffect.bind(fakes.catalog);

      fakes.catalog.sensorsInEffect = () =>
        real().filter(({ name }) => name === "tally");
      holder.refresh();

      expect(holder.current().rows).toEqual({
        tally: "not run",
        margin: "off",
      });
    });

    it("an_invalid_structure_file_is_a_failed_structure_row", () => {
      const fakes = fakesWith("tally");
      const holder = holderOver(fakes);

      holder.refresh();

      expect(holder.current().rows).not.toHaveProperty("structure");

      const before = holder.current().revision;

      fakes.findings.invalidate("structure");
      holder.refresh();

      expect(holder.current().rows.structure).toBe("failed");
      expect(holder.current().revision).toBe(before + 1);

      fakes.findings.save(ROOT, findingsOf("structure", {}));
      holder.refresh();

      expect(holder.current().rows.structure).toBe("ran");
    });

    it("a_failed_structure_row_is_published_beside_other_sensors_rows", () => {
      const fakes = fakesWith("tally", "margin");
      const holder = holderOver(fakes);

      fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
      fakes.findings.invalidate("structure");
      fakes.findings.invalidate("tally");
      fakes.findings.save(ROOT, findingsOf("margin", { "a.py": "h1" }));
      holder.refresh();

      expect(holder.current().rows).toEqual({
        margin: "ran",
        structure: "failed",
        tally: "failed",
      });
    });

    it("an_invalid_structure_file_is_failed_when_the_sensor_is_off", () => {
      const fakes = fakesWith("tally");
      const holder = holderOver(fakes);

      fakes.config.held = "sensors:\n  structure: off\n";
      fakes.config.settings = "off";
      fakes.findings.invalidate("structure");
      holder.refresh();

      expect(holder.current().rows.structure).toBe("failed");
      expect(holder.current().analysis.status).toEqual({ status: "off" });
    });

    it("an_invalid_findings_file_is_failed_even_with_no_entry_held", () => {
      const fakes = fakesWith("tally");
      const holder = holderOver(fakes);

      fakes.findings.invalidate("tally");
      holder.refresh();

      const state = holder.current();

      expect(state.results.tally?.results).toEqual([]);
      expect(state.rows.tally).toBe("failed");
    });

    it("an_invalid_overlay_alone_leaves_the_row_ran", () => {
      const fakes = fakesWith("tally");
      const holder = holderOver(fakes);

      fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
      fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
      fakes.findings.storedOverlays.set("tally", {
        name: "tally",
        status: "invalid",
        reason: "bad",
      });
      holder.refresh();

      expect(holder.current().results.tally?.overlayUnreadable).toBe(1);
      expect(holder.current().rows.tally).toBe("ran");
    });

    it("a_failed_plugin_run_never_makes_the_row_failed", () => {
      const fakes = fakesWith("tally");
      const holder = holderOver(fakes);

      fakes.active.start({ sensors: ["tally"], phase: "running" });
      fakes.active.report(started("tally"), {
        kind: "plugin-ended",
        name: "tally",
        state: "failed",
        failure: { reason: "no tests", diagnosis: null },
      });
      holder.refresh();

      expect(holder.current().rows.tally).toBe("not run");

      fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
      fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
      holder.refresh();

      expect(holder.current().rows.tally).toBe("ran");
    });

    it("an_unregistered_stored_file_reads_ran_stale_or_failed", () => {
      const fakes = fakesWith("tally");
      const holder = holderOver(fakes);

      fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
      fakes.findings.save(ROOT, findingsOf("older", { "a.py": "h1" }));
      holder.refresh();

      expect(holder.current().rows.older).toBe("ran");

      fakes.findings.save(ROOT, findingsOf("older", { "a.py": "h0" }));
      holder.refresh();

      expect(holder.current().rows.older).toBe("stale");

      fakes.findings.invalidate("older");
      holder.refresh();

      expect(holder.current().rows.older).toBe("failed");
    });

    it("a_scoped_sensor_with_an_unmeasured_module_is_stale_in_both_answers", () => {
      const fakes = createFakes();

      fakes.sensors.installed.set("tally", {
        name: "tally",
        runsTests: false,
        held: false,
        display: "TALLY",
        scoped: true,
      });
      const holder = holderOver(fakes);

      fakes.structure.save(
        ROOT,
        "python",
        structureOf({ "a.py": "h1", "b.py": "h2" }),
      );
      fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
      holder.refresh();

      const state = holder.current();

      expect(state.freshness.tally?.state).toBe("stale");
      expect(state.rows.tally).toBe("stale");
    });

    it("one_refresh_publishes_all_five_row_states", () => {
      const fakes = fakesWith("tally", "margin", "ledger", "gauge", "spare");
      const holder = holderOver(fakes);
      const real = fakes.catalog.sensorsInEffect.bind(fakes.catalog);

      fakes.catalog.sensorsInEffect = () =>
        real().filter(({ name }) => name !== "spare");
      fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
      fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
      fakes.findings.save(ROOT, findingsOf("margin", { "a.py": "h0" }));
      fakes.findings.invalidate("ledger");
      holder.refresh();

      expect(holder.current().rows).toEqual({
        gauge: "stale",
        ledger: "failed",
        margin: "stale",
        spare: "off",
        tally: "ran",
      });
    });
  });

  describe("unchecked kinds per language", () => {
    const expectedTable = () => {
      const names = [
        ...new Set(FIXTURE_LANGUAGES.map(({ name }) => name)),
      ].sort();

      return names
        .map((language) => {
          const rules = FIXTURE_LANGUAGES.filter(
            ({ name }) => name === language,
          );
          const supplied = (kind: string) =>
            rules.some((rule) => !uncheckedKindsOf(rule).includes(kind));

          const display = rules.find(
            (rule) => rule.display !== undefined && rule.display !== "",
          )?.display;

          return {
            language,
            display: display ?? language,
            unchecked: ["test-file", "supertype", "private-import"].filter(
              (kind) => !supplied(kind),
            ),
          };
        })
        .filter(({ unchecked }) => unchecked.length > 0);
    };

    it("publishes the real table from the committed language rules", () => {
      const holder = holderOver(fakesWith());

      expect(holder.current().analysis.uncheckedByLanguage).toEqual(
        expectedTable(),
      );
      expect(holder.current().analysis.uncheckedByLanguage).toHaveLength(5);
    });

    it("publishes nothing when no scanner publishes a rule", () => {
      const fakes = fakesWith();

      fakes.languages.given = [];

      expect(holderOver(fakes).current().analysis.uncheckedByLanguage).toEqual(
        [],
      );
    });

    it("reads the rules once and again only after rereadInstalled", () => {
      const fakes = fakesWith();
      const holder = holderOver(fakes);
      const before = holder.current();

      fakes.languages.given = [];
      holder.refresh();

      expect(holder.current().analysis.uncheckedByLanguage).toEqual(
        before.analysis.uncheckedByLanguage,
      );

      holder.rereadInstalled();

      expect(holder.current().analysis.uncheckedByLanguage).toEqual([]);
      expect(holder.current().revision).toBe(before.revision + 1);
    });

    it("leaves the revision alone on a quiet refresh", () => {
      const holder = holderOver(fakesWith());
      const before = holder.current().revision;

      holder.refresh();

      expect(holder.current().revision).toBe(before);
    });

    it("publishes nothing on a failed read and retries on the next refresh", () => {
      const fakes = fakesWith();
      let failing = true;

      fakes.languages.rules = (): LanguageRule[] => {
        if (failing) {
          throw new Error("unreadable");
        }

        return FIXTURE_LANGUAGES;
      };

      const holder = holderOver(fakes);

      expect(holder.current().analysis.uncheckedByLanguage).toEqual([]);

      failing = false;
      holder.refresh();

      expect(holder.current().analysis.uncheckedByLanguage).toEqual(
        expectedTable(),
      );
    });
  });
});

describe("an unreadable findings file is judged once", () => {
  function heldTally() {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
    fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
    holder.refresh();

    return { fakes, holder };
  }

  it("a_registered_name_holding_an_entry_is_failed_and_flagged_together", () => {
    const { fakes, holder } = heldTally();

    expect(holder.current().rows.tally).toBe("ran");
    expect(holder.current().results.tally?.results).toHaveLength(1);

    fakes.findings.invalidate("tally");
    holder.refresh();

    expect(holder.current().rows.tally).toBe("failed");
    expect(holder.current().results.tally?.findingsUnreadable).toBe(1);
  });

  it("the_same_file_made_valid_again_is_ran_and_unflagged", () => {
    const { fakes, holder } = heldTally();

    fakes.findings.invalidate("tally");
    holder.refresh();
    fakes.findings.save(ROOT, findingsOf("tally", { "a.py": "h1" }));
    holder.refresh();

    expect(holder.current().rows.tally).toBe("ran");
    expect(holder.current().results.tally?.findingsUnreadable).toBe(0);
  });

  it("an_unregistered_stored_name_is_failed_with_no_results_key", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.findings.invalidate("margin");
    holder.refresh();

    expect(holder.current().rows.margin).toBe("failed");
    expect(holder.current().results.margin).toBeUndefined();
  });

  it("one_refresh_mixes_no_entry_entry_overlay_and_valid_names", () => {
    const fakes = fakesWith("bare", "held", "over", "plain", "commit");
    const holder = holderOver(fakes);
    const at = "c".repeat(40);

    fakes.structure.save(ROOT, "python", structureOf({ "a.py": "h1" }));
    fakes.findings.save(ROOT, findingsOf("held", { "a.py": "h1" }));
    fakes.findings.save(ROOT, findingsOf("over", { "a.py": "h1" }));
    fakes.findings.save(ROOT, findingsOf("plain", { "a.py": "h1" }));
    holder.refresh();

    fakes.findings.invalidate("bare");
    fakes.findings.invalidate("held");
    fakes.findings.storedOverlays.set("over", {
      name: "over",
      status: "invalid",
      reason: "bad",
    });
    fakes.findings.holdCommit(at, {
      name: "commit",
      status: "invalid",
      reason: "the document is not valid",
    });
    holder.refresh();

    const state = holder.current();
    const flags = (name: string) => [
      state.results[name]?.findingsUnreadable,
      state.results[name]?.overlayUnreadable,
    ];

    expect([
      state.rows.bare,
      state.rows.held,
      state.rows.over,
      state.rows.plain,
      state.rows.commit,
    ]).toEqual(["failed", "failed", "ran", "ran", "stale"]);
    expect(flags("bare")).toEqual([0, 0]);
    expect(flags("held")).toEqual([1, 0]);
    expect(flags("over")).toEqual([0, 1]);
    expect(flags("plain")).toEqual([0, 0]);
    expect(flags("commit")).toEqual([1, 0]);
    expect(state.results.bare?.results).toEqual([]);
    expect(state.results.commit?.results[0]?.findingsUnreadable).toBe(true);
  });
});

describe("repository state holder outcomes", () => {
  const DIAGNOSIS = { code: "no-tests", line: "no tests ran" };

  function failed(name: string, reason = "it broke"): RunReport {
    return {
      kind: "plugin-ended",
      name,
      state: "failed",
      failure: { reason, diagnosis: DIAGNOSIS },
    };
  }

  function first(...names: string[]) {
    const fakes = fakesWith(...names);
    const holder = holderOver(fakes);

    fakes.active.start({ sensors: names, phase: "running" });
    holder.refresh();

    return { fakes, holder };
  }

  it("records a failed sense plugin's reason, diagnosis and finish time when it ends", () => {
    const { fakes, holder } = first("crap");

    fakes.active.report(started("crap"));
    holder.refresh();
    fakes.clock.advance(5_000);
    fakes.active.report(failed("crap"));
    holder.refresh();

    expect(holder.current().outcomes.crap).toEqual({
      failure: { reason: "it broke", diagnosis: DIAGNOSIS },
      finishedAt: fakes.clock.now(),
    });
  });

  it("keeps a failure when a later run does not include the plugin", () => {
    const { fakes, holder } = first("crap", "lint");

    fakes.active.report(started("crap"), failed("crap"));
    holder.refresh();

    expect(holder.current().outcomes.crap).toBeDefined();

    fakes.active.start({ runId: "run-2", sensors: ["lint"], phase: "running" });
    fakes.active.report(started("lint"), ended("lint"));
    holder.refresh();

    expect(holder.current().outcomes.crap?.failure?.reason).toBe("it broke");
    expect(holder.current().outcomes.lint?.failure).toBeNull();
  });

  it("clears a failure when the plugin later finishes ok and stamps the new time", () => {
    const { fakes, holder } = first("crap");

    fakes.active.report(started("crap"), failed("crap"));
    holder.refresh();
    fakes.clock.advance(9_000);
    fakes.active.start({ runId: "run-2", sensors: ["crap"], phase: "running" });
    fakes.active.report(started("crap"), ended("crap"));
    holder.refresh();

    expect(holder.current().outcomes.crap).toEqual({
      failure: null,
      finishedAt: fakes.clock.now(),
    });
  });

  it("leaves outcomes alone for a stopped plugin", () => {
    const { fakes, holder } = first("crap", "lint");

    fakes.active.report(started("crap"), failed("crap"));
    holder.refresh();

    const before = holder.current().outcomes;

    fakes.active.start({
      runId: "run-2",
      sensors: ["crap", "lint"],
      phase: "running",
    });
    fakes.active.report(
      started("crap"),
      { kind: "plugin-ended", name: "crap", state: "stopped" },
      started("lint"),
      { kind: "plugin-ended", name: "lint", state: "stopped" },
    );
    holder.refresh();

    expect(holder.current().outcomes).toEqual(before);
    expect(holder.current().outcomes.lint).toBeUndefined();
  });

  it("records nothing for a plugin already ended when the holder first reads the run", () => {
    const fakes = fakesWith("crap");
    const holder = holderOver(fakes);

    fakes.active.start({ sensors: ["crap"], phase: "running" });
    fakes.active.report(started("crap"), failed("crap"));
    holder.refresh();

    expect(holder.current().outcomes).toEqual({});
  });

  it("records exactly one outcome for a plugin seen running and then failed", () => {
    const { fakes, holder } = first("crap");

    fakes.active.report(started("crap"));
    holder.refresh();

    expect(holder.current().outcomes).toEqual({});

    fakes.active.report(failed("crap"));
    holder.refresh();

    expect(Object.keys(holder.current().outcomes)).toEqual(["crap"]);

    const recorded = holder.current().outcomes.crap;

    fakes.clock.advance(1_000);
    holder.refresh();

    expect(holder.current().outcomes.crap).toEqual(recorded);
  });

  it("keeps outcomes when the run marker is removed", () => {
    const { fakes, holder } = first("crap");

    fakes.active.report(started("crap"), failed("crap"));
    holder.refresh();

    const recorded = holder.current().outcomes;

    expect(recorded.crap).toBeDefined();

    fakes.active.clear();
    holder.refresh();

    expect(holder.current().run).toBeNull();
    expect(holder.current().outcomes).toEqual(recorded);
  });

  it("records a failed describe plugin under describe with the tally's first failure", () => {
    const fakes = fakesWith();
    const holder = holderOver(fakes);

    fakes.active.start({ describe: true, phase: "running" });
    holder.refresh();
    fakes.active.report(
      {
        kind: "plugin-started",
        name: "describe",
        phase: "describe",
        progress: { done: 0, total: 2, unit: "files" },
      },
      ...["a.py", "b.py"].map(
        (name): RunReport => ({
          kind: "plugin-item",
          name: "describe",
          phase: "describe",
          item: name,
          ok: false,
          reason: `${name} broke`,
        }),
      ),
    );
    holder.refresh();

    expect(holder.current().outcomes.describe?.failure?.reason).toBe(
      "a.py broke",
    );
  });

  it("records a halted describe whose every file failed as failed, and one with some described as ok", () => {
    const halt = {
      cause: "failures" as const,
      reason: "too many",
      described: 0,
      notDescribed: 2,
      threshold: 1,
    };

    function halted(oks: boolean[]) {
      const fakes = fakesWith();
      const holder = holderOver(fakes);

      fakes.active.start({ describe: true, phase: "running" });
      holder.refresh();
      fakes.active.report(
        {
          kind: "plugin-started",
          name: "describe",
          phase: "describe",
          progress: { done: 0, total: 5, unit: "files" },
        },
        ...oks.map(
          (ok, at): RunReport => ({
            kind: "plugin-item",
            name: "describe",
            phase: "describe",
            item: `f${at}.py`,
            ok,
            reason: ok ? "" : `f${at}.py broke`,
          }),
        ),
        { kind: "describe-halted", halt },
      );
      holder.refresh();

      return { fakes, holder };
    }

    expect(
      halted([false, false]).holder.current().outcomes.describe?.failure,
    ).not.toBeNull();

    const mixed = halted([true, false]);

    expect(mixed.holder.current().outcomes.describe?.failure).toBeNull();
  });

  it("keeps partial results as separate entries when a run ends crap failed, lint ok and mutation stopped", () => {
    const { fakes, holder } = first("crap", "lint", "mutation");

    fakes.active.report(
      started("crap"),
      failed("crap"),
      started("lint"),
      ended("lint"),
      started("mutation"),
      { kind: "plugin-ended", name: "mutation", state: "stopped" },
    );
    holder.refresh();

    const { outcomes } = holder.current();

    expect(outcomes.crap?.failure?.reason).toBe("it broke");
    expect(outcomes.lint?.failure).toBeNull();
    expect(outcomes.mutation).toBeUndefined();
  });

  it("structure row is never-run before a scan is adopted", () => {
    const holder = holderOver(createFakes());
    const before = holder.current();

    holder.scanChanged({
      files: [{ path: "a.py", kind: "modified" }],
      moved: null,
    });

    expect(before.structure).toEqual({ kind: "never-run" });
    expect(holder.current().structure).toEqual({ kind: "never-run" });
    expect(holder.current().revision).toBe(before.revision);
  });

  it("scanSeeded sets a current row at 0 and does not replace an adopted scan", () => {
    const fakes = createFakes();
    const holder = holderOver(fakes);
    const changes = {
      files: [{ path: "a.py", kind: "modified" as const }],
      moved: null,
    };

    expect(holder.current().structure).toEqual({ kind: "never-run" });

    holder.scanSeeded();

    expect(holder.current().structure).toEqual({ kind: "current", at: 0 });

    holder.scanChanged(changes);

    expect(holder.current().structure).toEqual({
      kind: "out-of-date",
      at: 0,
      changes,
    });

    const adopted = holderOver(fakes);

    fakes.clock.awake();
    adopted.scanAdopted();
    adopted.scanSeeded();

    expect(adopted.current().structure).toEqual({
      kind: "current",
      at: fakes.clock.now(),
    });
  });

  it("adopting a scan publishes current at the wall-clock time", () => {
    const fakes = createFakes();
    const holder = holderOver(fakes);

    expect(holder.current().structure.kind).toBe("never-run");

    fakes.clock.awake();
    holder.scanAdopted();

    expect(holder.current().structure).toEqual({
      kind: "current",
      at: fakes.clock.now(),
    });
    expect(fakes.clock.awake()).not.toBe(fakes.clock.now() - 1);
  });

  it("changes make the row out-of-date and carry them", () => {
    const fakes = createFakes();
    const holder = holderOver(fakes);
    const changes = {
      files: [{ path: "a.py", kind: "modified" as const }],
      moved: null,
    };
    const moved = {
      files: [],
      moved: { branch: "main", commit: "abc1234" },
    };

    holder.scanAdopted();
    holder.scanChanged(changes);

    expect(holder.current().structure).toEqual({
      kind: "out-of-date",
      at: fakes.clock.now(),
      changes,
    });

    holder.scanChanged(moved);

    expect(holder.current().structure).toEqual({
      kind: "current",
      at: fakes.clock.now(),
      moved: moved.moved,
    });
  });

  it("no changes after changes returns to current at the same time", () => {
    const fakes = createFakes();
    const holder = holderOver(fakes);

    holder.scanAdopted();

    const adoptedAt = fakes.clock.now();

    holder.scanChanged({
      files: [{ path: "a.py", kind: "added" }],
      moved: null,
    });
    fakes.clock.advance(5_000);
    holder.scanChanged(NO_CHANGES);

    expect(holder.current().structure).toEqual({
      kind: "current",
      at: adoptedAt,
    });
  });

  it("a second adoption replaces the first", () => {
    const fakes = createFakes();
    const holder = holderOver(fakes);

    holder.scanAdopted();
    holder.scanChanged({
      files: [{ path: "a.py", kind: "deleted" }],
      moved: null,
    });
    fakes.clock.advance(7_000);
    holder.scanAdopted();

    expect(holder.current().structure).toEqual({
      kind: "current",
      at: fakes.clock.now(),
    });
  });

  it("the same changes published twice move the revision once", () => {
    const holder = holderOver(createFakes());
    const changes = {
      files: [{ path: "a.py", kind: "modified" as const }],
      moved: null,
    };

    holder.scanAdopted();

    const before = holder.current().revision;

    holder.scanChanged(changes);
    holder.scanChanged({ ...changes, files: [...changes.files] });

    expect(holder.current().revision).toBe(before + 1);
  });

  describe("descriptions", () => {
    const READ: DescriptionLines = {
      kind: "read",
      at: 4,
      described: ["a.py"],
      stale: [],
    };

    function holderReading(fakes: ReturnType<typeof createFakes>) {
      fakes.describer.registered = true;
      fakes.structure.save(ROOT, "python", structureOf({ "a.py": "hash-a" }));
      fakes.responsibilities.modified.set(ROOT, 4);
      storeLine(fakes, "hash-a");

      const readWithTime = fakes.responsibilities.readWithTime.bind(
        fakes.responsibilities,
      );
      let calls = 0;

      fakes.responsibilities.readWithTime = (root) => {
        calls += 1;

        return readWithTime(root);
      };

      const holder = new RepositoryStateHolder(
        ROOT,
        repositoryStateDependenciesOf(fakes),
      );

      return { holder, calls: () => calls };
    }

    function storeLine(
      fakes: ReturnType<typeof createFakes>,
      sourceHash: string,
    ): void {
      const held = fakes.responsibilities.read(ROOT);

      held.set("a.py", {
        line: "Places orders.",
        sourceHash,
        describer: fakes.describer.command,
        version: fakes.describer.version,
      });
      fakes.responsibilities.write(ROOT, held);
    }

    it("descriptions are unread until the lines are read", () => {
      const fakes = createFakes();
      const { holder } = holderReading(fakes);

      fakes.responsibilities.readWithTime = () => {
        throw new Error("unreadable");
      };

      holder.refresh();

      expect(holder.current().descriptions).toEqual({ kind: "unread" });
    });

    it("the lines read over the repositories and the describer are published", () => {
      const { holder } = holderReading(createFakes());

      holder.refresh();

      expect(holder.current().descriptions).toEqual(READ);
    });

    it("a config edit that makes the config valid reads the lines again", () => {
      const fakes = createFakes();
      const { holder, calls } = holderReading(fakes);

      fakes.config.invalid = ["x"];
      fakes.config.held = "a";
      holder.refresh();

      expect(holder.current().descriptions).toEqual({ kind: "unread" });
      expect(calls()).toBe(0);

      fakes.config.invalid = null;
      fakes.config.held = "b";
      holder.refresh();

      expect(holder.current().descriptions).toEqual(READ);
      expect(calls()).toBe(1);
    });

    it("an unchanged file is not read again", () => {
      const { holder, calls } = holderReading(createFakes());

      holder.refresh();

      expect(calls()).toBe(1);

      holder.refresh();
      holder.refresh();

      expect(calls()).toBe(1);
    });

    it("a changed responsibilities file is read again and moves the revision once", () => {
      const fakes = createFakes();
      const { holder, calls } = holderReading(fakes);

      holder.refresh();

      const first = holder.current();

      expect(calls()).toBe(1);

      storeLine(fakes, "old");
      fakes.responsibilities.textHash = "changed";
      holder.refresh();
      holder.refresh();

      expect(calls()).toBe(2);
      expect(holder.current().descriptions).toEqual({
        ...READ,
        stale: ["a.py"],
      });
      expect(holder.current().revision).toBe(first.revision + 1);
    });

    it("an edited described file publishes stale without reading the lines again", () => {
      const fakes = createFakes();
      const { holder, calls } = holderReading(fakes);

      holder.scanSeeded();

      const first = holder.current();

      holder.scanChanged({
        files: [{ path: "a.py", kind: "modified" }],
        moved: null,
      });

      expect(holder.current().descriptions).toEqual({
        ...READ,
        stale: ["a.py"],
      });
      expect(holder.current().revision).toBe(first.revision + 1);
      expect(calls()).toBe(1);

      holder.scanChanged({ files: [], moved: null });

      expect(holder.current().descriptions).toEqual(READ);
    });

    it("reinstalling a describer reads the lines again", () => {
      const { holder, calls } = holderReading(createFakes());

      holder.refresh();

      expect(calls()).toBe(1);

      holder.rereadInstalled();

      expect(calls()).toBe(2);
    });

    it("the same lines read twice move the revision once", () => {
      const fakes = createFakes();
      const { holder } = holderReading(fakes);

      holder.refresh();

      const first = holder.current().revision;

      holder.rereadInstalled();

      expect(holder.current().revision).toBe(first);
    });
  });
});

describe("repository state holder earlier failure", () => {
  const FAILURE = { sensor: "scan", suite: null, code: "boom", reason: "bad" };

  function afterFailedRun() {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({
      runId: "run-a",
      sensors: ["tally"],
      phase: "running",
    });
    holder.refresh();
    fakes.active.end("failed", undefined, { failure: FAILURE });
    holder.refresh();

    return { fakes, holder };
  }

  function startNext(
    fakes: ReturnType<typeof fakesWith>,
    holder: ReturnType<typeof holderOver>,
  ) {
    fakes.active.start({
      runId: "run-b",
      sensors: ["tally"],
      phase: "running",
    });
    holder.refresh();
  }

  it("reports_the_failed_run_while_the_next_run_is_active", () => {
    const { fakes, holder } = afterFailedRun();

    expect(holder.current().earlierFailure).toBeNull();

    startNext(fakes, holder);

    expect(holder.current().run?.id).toBe("run-b");
    expect(holder.current().earlierFailure).toEqual({
      runId: "run-a",
      failure: FAILURE,
      exit: 1,
    });
  });

  it("keeps_the_earlier_failure_across_the_next_runs_progress", () => {
    const { fakes, holder } = afterFailedRun();

    startNext(fakes, holder);

    const held = holder.current().earlierFailure;

    fakes.active.report(started("tally"));
    holder.refresh();

    expect(holder.current().earlierFailure).toEqual(held);
    expect(held).not.toBeNull();
  });

  it("clears_the_earlier_failure_in_the_revision_the_next_run_ends", () => {
    const { fakes, holder } = afterFailedRun();

    startNext(fakes, holder);

    const before = holder.current().revision;

    fakes.active.end("finished");
    holder.refresh();

    expect(holder.current().run?.state).toBe("finished");
    expect(holder.current().earlierFailure).toBeNull();
    expect(holder.current().revision).toBe(before + 1);
  });

  it("reports_nothing_when_the_earlier_run_finished", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({
      runId: "run-a",
      sensors: ["tally"],
      phase: "running",
    });
    holder.refresh();
    fakes.active.end("finished");
    holder.refresh();
    startNext(fakes, holder);

    expect(holder.current().run?.id).toBe("run-b");
    expect(holder.current().earlierFailure).toBeNull();
  });

  it("reports_nothing_when_the_earlier_run_was_never_seen_to_end", () => {
    const fakes = fakesWith("tally");
    const holder = holderOver(fakes);

    fakes.active.start({
      runId: "run-a",
      sensors: ["tally"],
      phase: "running",
    });
    holder.refresh();
    startNext(fakes, holder);

    expect(holder.current().run?.id).toBe("run-b");
    expect(holder.current().earlierFailure).toBeNull();
  });

  it("names_only_the_run_immediately_before_the_active_one", () => {
    const { fakes, holder } = afterFailedRun();

    startNext(fakes, holder);
    fakes.active.end("finished");
    holder.refresh();
    fakes.active.start({
      runId: "run-c",
      sensors: ["tally"],
      phase: "running",
    });
    holder.refresh();

    expect(holder.current().run?.id).toBe("run-c");
    expect(holder.current().earlierFailure).toBeNull();
  });
});

describe("repository state holder start window", () => {
  const START: PendingStart = {
    describe: false,
    sense: ["crap"],
    planned: { crap: 40_000 },
    window: "w-1",
  };

  function marker(startedBy: "app" | "cli", runId: string) {
    return { runId, startedBy, sensors: ["crap"], phase: "checking" as const };
  }

  it("publishes the window that asked for the start on the run", () => {
    const fakes = fakesWith("crap");
    const holder = holderOver(fakes);

    holder.expectStart(START);
    fakes.active.start(marker("app", "run-1"));
    holder.refresh();

    expect(holder.current().run?.startedFrom).toBe("w-1");
  });

  it("gives a command-line run no window even with a start held", () => {
    const fakes = fakesWith("crap");
    const holder = holderOver(fakes);

    holder.expectStart(START);
    fakes.active.start(marker("cli", "run-1"));
    holder.refresh();

    expect(holder.current().run?.startedBy).toBe("cli");
    expect(holder.current().run?.startedFrom).toBeNull();
  });

  it("gives a run no window when the held start named none", () => {
    const fakes = fakesWith("crap");
    const holder = holderOver(fakes);

    holder.expectStart({ ...START, window: null });
    fakes.active.start(marker("app", "run-1"));
    holder.refresh();

    expect(holder.current().run?.startedFrom).toBeNull();
  });

  it("keeps the first held start when a second arrives before the run is read", () => {
    const fakes = fakesWith("crap");
    const holder = holderOver(fakes);

    holder.expectStart(START);
    holder.expectStart({ ...START, planned: null, window: "w-2" });
    fakes.active.start(marker("app", "run-1"));
    fakes.active.report(started("crap"));
    holder.refresh();

    expect(holder.current().run?.remaining).toEqual({
      ms: 40_000,
      silent: [],
    });
    expect(holder.current().run?.startedFrom).toBe("w-1");
  });

  it("a release by a start that was never held leaves the held start", () => {
    const fakes = fakesWith("crap");
    const holder = holderOver(fakes);
    const second = { ...START, planned: null, window: "w-2" };

    holder.expectStart(START);
    holder.expectStart(second);
    holder.releaseStart(second);

    expect(holder.current().work.running).not.toEqual([]);

    fakes.active.start(marker("app", "run-1"));
    fakes.active.report(started("crap"));
    holder.refresh();

    expect(holder.current().run?.startedFrom).toBe("w-1");
    expect(holder.current().run?.remaining).toEqual({
      ms: 40_000,
      silent: [],
    });
  });

  it("a release of the held start clears it", () => {
    const fakes = fakesWith("crap");
    const holder = holderOver(fakes);

    holder.expectStart(START);
    holder.releaseStart(START);
    fakes.active.start(marker("app", "run-1"));
    holder.refresh();

    expect(holder.current().run?.startedFrom).toBeNull();
  });

  it("a late release does not clear a later held start", () => {
    const fakes = fakesWith("crap");
    const holder = holderOver(fakes);
    const first = { ...START, window: "w-1" };
    const later = { ...START, window: "w-2" };

    holder.expectStart(first);
    fakes.active.start(marker("app", "run-1"));
    holder.refresh();
    fakes.active.end("finished");
    holder.refresh();
    holder.expectStart(later);
    holder.releaseStart(first);

    expect(holder.current().work.running).not.toEqual([]);

    fakes.active.start(marker("app", "run-2"));
    holder.refresh();

    expect(holder.current().run?.startedFrom).toBe("w-2");
  });
});
