import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  type AccumulatedOverlay,
  DocumentCommit,
  type FindingsRepository,
  PluginName,
  RepositoryRoot,
  type RunScope,
  type SensorFindings,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { FakeFindingsRepository } from "../../core/test/fakes/fake-findings-repository.js";
import { FindingsAdapter } from "../src/adapters/filesystem/findings-adapter.js";
import { nodeIo } from "../src/cli.js";

const COMMIT = "a".repeat(40);
const OTHER = "b".repeat(40);
const WORKING: RunScope = { kind: "working-tree" };
const AT_COMMIT: RunScope = { kind: "commit", commit: COMMIT };

function document(
  commit: string,
  name = "quick",
  findings: SensorFindings["findings"] = [],
): SensorFindings {
  return {
    sensor: { name, version: "1" },
    commit,
    modified: false,
    settings: {},
    reportedAt: "2026-01-01T00:00:00Z",
    findings,
    inputs: {},
  } as SensorFindings;
}

function put(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function adapterSide() {
  const root = makeTempDir("findings-conclude-");
  const repository: FindingsRepository = new FindingsAdapter(nodeIo());
  const staged = (
    scope: RunScope,
    value: SensorFindings,
    overlay: AccumulatedOverlay | null = null,
  ) => repository.stage(RepositoryRoot.of(root), scope, value, overlay);

  return { root, repository, staged };
}

describe("conclude", () => {
  it("stores_a_valid_staged_document_over_the_stored_one_and_leaves_the_overlay", () => {
    const { root, repository, staged } = adapterSide();
    const path = repository.findingsPath(
      RepositoryRoot.of(root),
      PluginName.of("quick"),
      WORKING,
    ).value;

    put(path, "old\n");
    staged(WORKING, document(COMMIT), { metrics: [], values: {} });

    const bytes = readFileSync(`${path}.tmp`, "utf8");

    expect(
      repository.conclude(
        RepositoryRoot.of(root),
        WORKING,
        PluginName.of("quick"),
        DocumentCommit.of(COMMIT),
      ),
    ).toEqual({
      status: "stored",
    });
    expect(readFileSync(path, "utf8")).toBe(bytes);
    expect(existsSync(`${path}.tmp`)).toBe(false);
  });

  it("stores_a_smaller_document_over_a_larger_stored_one", () => {
    const { root, repository, staged } = adapterSide();
    const path = repository.findingsPath(
      RepositoryRoot.of(root),
      PluginName.of("quick"),
      WORKING,
    ).value;

    put(path, `${"x".repeat(5000)}\n`);

    expect(existsSync(path)).toBe(true);

    staged(WORKING, document(COMMIT));

    expect(
      repository.conclude(
        RepositoryRoot.of(root),
        WORKING,
        PluginName.of("quick"),
        DocumentCommit.of(COMMIT),
      ).status,
    ).toBe("stored");
    expect(JSON.parse(readFileSync(path, "utf8")).commit).toBe(COMMIT);
  });

  it("is_absent_and_changes_nothing_without_a_staged_file", () => {
    const { root, repository } = adapterSide();
    const path = repository.findingsPath(
      RepositoryRoot.of(root),
      PluginName.of("quick"),
      WORKING,
    ).value;

    put(path, "old\n");

    expect(existsSync(path)).toBe(true);
    expect(
      repository.conclude(
        RepositoryRoot.of(root),
        WORKING,
        PluginName.of("quick"),
        DocumentCommit.of(COMMIT),
      ),
    ).toEqual({
      status: "absent",
    });
    expect(readFileSync(path, "utf8")).toBe("old\n");
  });

  it("refuses_and_removes_a_staged_file_that_is_not_json", () => {
    const { root, repository } = adapterSide();
    const path = repository.findingsPath(
      RepositoryRoot.of(root),
      PluginName.of("quick"),
      WORKING,
    ).value;

    put(path, "old\n");
    put(`${path}.tmp`, "not json");

    const result = repository.conclude(
      RepositoryRoot.of(root),
      WORKING,
      PluginName.of("quick"),
      DocumentCommit.of(COMMIT),
    );

    expect(result.status).toBe("invalid");
    expect(
      result.status === "invalid" &&
        result.reason.startsWith("findings is not valid JSON:"),
    ).toBe(true);
    expect(existsSync(`${path}.tmp`)).toBe(false);
    expect(readFileSync(path, "utf8")).toBe("old\n");
  });

  it("refuses_and_removes_a_staged_document_that_is_not_findings", () => {
    const { root, repository } = adapterSide();
    const path = repository.findingsPath(
      RepositoryRoot.of(root),
      PluginName.of("quick"),
      WORKING,
    ).value;

    put(path, "old\n");
    put(`${path}.tmp`, '{"not":"findings"}');

    const result = repository.conclude(
      RepositoryRoot.of(root),
      WORKING,
      PluginName.of("quick"),
      DocumentCommit.of(COMMIT),
    );

    expect(result.status === "invalid" && result.reason !== "").toBe(true);
    expect(existsSync(`${path}.tmp`)).toBe(false);
    expect(readFileSync(path, "utf8")).toBe("old\n");
  });

  it("stores_under_the_commit_folder_for_a_commit_scope", () => {
    const { root, repository, staged } = adapterSide();

    staged(AT_COMMIT, document(COMMIT));

    expect(
      repository.conclude(
        RepositoryRoot.of(root),
        AT_COMMIT,
        PluginName.of("quick"),
        DocumentCommit.of(COMMIT),
      ).status,
    ).toBe("stored");
    expect(
      existsSync(
        join(
          root,
          ".recognizer",
          "cache",
          "commits",
          COMMIT,
          "findings",
          "quick.json",
        ),
      ),
    ).toBe(true);
  });

  it("keeps_a_staged_overlay_for_the_settle_step", () => {
    const { root, repository, staged } = adapterSide();

    staged(WORKING, document(COMMIT), { metrics: [], values: {} });
    repository.conclude(
      RepositoryRoot.of(root),
      WORKING,
      PluginName.of("quick"),
      DocumentCommit.of(COMMIT),
    );

    const overlay = join(
      root,
      ".recognizer",
      "cache",
      "overlays",
      "quick.json.tmp",
    );

    expect(existsSync(overlay)).toBe(true);
  });

  it.each([
    ["another_commit", document(OTHER)],
    ["another_sensor", document(COMMIT, "other")],
  ])("refuses_a_staged_document_for_%s_on_both_sides", (_title, value) => {
    const real = adapterSide();
    const fake = new FakeFindingsRepository();

    const path = real.repository.findingsPath(
      RepositoryRoot.of(real.root),
      PluginName.of("quick"),
      WORKING,
    ).value;

    real.staged(WORKING, value);

    const own = real.repository.findingsPath(
      RepositoryRoot.of(real.root),
      PluginName.of(value.sensor.name),
      WORKING,
    ).value;

    put(`${path}.tmp`, readFileSync(`${own}.tmp`, "utf8"));
    fake.staged.set("working-tree::quick", { document: value, overlay: null });

    const onDisk = real.repository.conclude(
      RepositoryRoot.of(real.root),
      WORKING,
      PluginName.of("quick"),
      DocumentCommit.of(COMMIT),
    );
    const held = fake.conclude(
      RepositoryRoot.of("/r"),
      WORKING,
      PluginName.of("quick"),
      DocumentCommit.of(COMMIT),
    );

    expect(onDisk.status).toBe("invalid");
    expect(held.status).toBe("invalid");
    expect(held.status === "invalid" && held.reason !== "").toBe(true);
    expect(existsSync(`${path}.tmp`)).toBe(false);
    expect(fake.stored.size).toBe(0);
  });

  it("agrees_between_adapter_and_fake_on_stored_absent_and_commit_scope", () => {
    const real = adapterSide();
    const fake = new FakeFindingsRepository();

    expect(
      fake.conclude(
        RepositoryRoot.of("/r"),
        WORKING,
        PluginName.of("quick"),
        DocumentCommit.of(COMMIT),
      ),
    ).toEqual(
      real.repository.conclude(
        RepositoryRoot.of(real.root),
        WORKING,
        PluginName.of("quick"),
        DocumentCommit.of(COMMIT),
      ),
    );

    real.staged(WORKING, document(COMMIT));
    fake.stage(RepositoryRoot.of("/r"), WORKING, document(COMMIT), null);

    expect(
      fake.conclude(
        RepositoryRoot.of("/r"),
        WORKING,
        PluginName.of("quick"),
        DocumentCommit.of(COMMIT),
      ),
    ).toEqual(
      real.repository.conclude(
        RepositoryRoot.of(real.root),
        WORKING,
        PluginName.of("quick"),
        DocumentCommit.of(COMMIT),
      ),
    );
    expect(fake.stored.get("quick")).toMatchObject({
      status: "read",
      document: document(COMMIT),
    });

    real.staged(AT_COMMIT, document(COMMIT));
    fake.stage(RepositoryRoot.of("/r"), AT_COMMIT, document(COMMIT), null);

    expect(
      fake.conclude(
        RepositoryRoot.of("/r"),
        AT_COMMIT,
        PluginName.of("quick"),
        DocumentCommit.of(COMMIT),
      ),
    ).toEqual(
      real.repository.conclude(
        RepositoryRoot.of(real.root),
        AT_COMMIT,
        PluginName.of("quick"),
        DocumentCommit.of(COMMIT),
      ),
    );
    expect(fake.commits.get(COMMIT)?.stored.get("quick")).toMatchObject({
      status: "read",
    });
  });
});
