import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  decide,
  HOSTED_RUNNER,
  MACOS_RUNNER,
  render,
  renderRunner,
  runnerFor,
} from "./ci-changes.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

const UNITS = JSON.parse(
  readFileSync(`${ROOT}tools/packaging/units.json`, "utf8"),
).units;

const NODE = UNITS.filter((entry) => entry.runtime === "node").map(
  (entry) => entry.unit,
);

const MACOS = UNITS.filter((entry) => entry.runtime !== "node").map(
  (entry) => entry.unit,
);

function selected(result) {
  return [...result.node_units, ...result.macos_units];
}

describe("ci-changes", () => {
  it("runs every unit and the toolchain on push", () => {
    expect(decide("push", [], UNITS)).toEqual({
      node_units: NODE,
      macos_units: MACOS,
      toolchain: true,
      rust: true,
    });
  });

  it("runs only the structure unit for a core-only pull request, and the toolchain that packs core", () => {
    expect(decide("pull_request", ["packages/core/src/a.ts"], UNITS)).toEqual({
      node_units: ["sense-structure"],
      macos_units: [],
      toolchain: true,
      rust: false,
    });
  });

  it("selects the structure unit for a cli-only change and not for a scanner-only one", () => {
    expect(
      selected(decide("pull_request", ["packages/cli/src/a.ts"], UNITS)),
    ).toContain("sense-structure");
    expect(
      selected(
        decide("pull_request", ["packages/scanners/rust/src/lib.rs"], UNITS),
      ),
    ).not.toContain("sense-structure");
  });

  it("runs only the scanner's unit for a scanner-only pull request, and no toolchain", () => {
    expect(
      decide("pull_request", ["packages/scanners/rust/src/lib.rs"], UNITS),
    ).toEqual({
      node_units: [],
      macos_units: ["scan-rust"],
      toolchain: false,
      rust: true,
    });
  });

  it("runs every unit when what builds or verifies them changed", () => {
    for (const file of [
      "tools/scripts/build-plugin.mjs",
      "tools/packaging/units.json",
      "schema/scan.schema.json",
      "package-lock.json",
      ".github/workflows/check.yml",
    ]) {
      expect(decide("pull_request", [file], UNITS), file).toMatchObject({
        node_units: NODE,
        macos_units: MACOS,
      });
    }
  });

  it("runs nothing self-hosted for a test-only change", () => {
    expect(decide("pull_request", ["fixtures/x.json"], UNITS)).toEqual({
      node_units: [],
      macos_units: [],
      toolchain: false,
      rust: false,
    });
  });

  it("renders github output lines", () => {
    expect(
      render({
        node_units: ["describe-claude"],
        macos_units: ["sensors"],
        toolchain: false,
        rust: false,
      }),
    ).toBe(
      'node_units=["describe-claude"]\nmacos_units=["sensors"]\ntoolchain=false\nrust=false\n',
    );
  });

  it("packages the node units on a hosted runner and every other unit on the self-hosted macOS runner", () => {
    expect(NODE).toEqual([
      "scan-typescript",
      "sense-structure",
      "describe-claude",
    ]);
    expect(MACOS).toEqual([
      "scan-python",
      "scan-kotlin",
      "scan-csharp",
      "scan-rust",
      "sensors",
    ]);

    for (const entry of UNITS) {
      expect(runnerFor(entry), entry.unit).toEqual(
        NODE.includes(entry.unit) ? HOSTED_RUNNER : MACOS_RUNNER,
      );
    }
  });

  it("runs nothing self-hosted for a pull request that changes only node units", () => {
    for (const file of [
      "packages/sensor-structure/src/a.ts",
      "packages/scanners/typescript/src/a.ts",
      "packages/describers/claude/src/a.ts",
    ]) {
      const result = decide("pull_request", [file], UNITS);

      expect(result.macos_units, file).toEqual([]);
      expect(result.toolchain, file).toBe(false);
      expect(result.rust, file).toBe(false);
      expect(result.node_units.length, file).toBeGreaterThan(0);
    }
  });

  it("renders the runner a unit's build needs as a github output line", () => {
    const unit = (name) => UNITS.find((entry) => entry.unit === name);

    expect(renderRunner(unit("describe-claude"))).toBe(
      'runs-on="ubuntu-latest"\n',
    );
    expect(renderRunner(unit("scan-rust"))).toBe(
      'runs-on=["self-hosted","macOS","ARM64"]\n',
    );
  });

  it("gates the self-hosted jobs on the changes job and leaves test alone", () => {
    const jobs = parse(
      readFileSync(`${ROOT}.github/workflows/check.yml`, "utf8"),
    ).jobs;

    expect(jobs.changes["runs-on"]).toBe("ubuntu-latest");
    expect(jobs.toolchain.needs).toContain("changes");
    expect(jobs.plugins.needs).toContain("changes");
    expect(jobs.plugins["runs-on"]).toEqual(MACOS_RUNNER);
    expect(jobs.plugins.strategy.matrix.unit).toContain(
      "needs.changes.outputs.macos_units",
    );
    expect(jobs["node-plugins"].needs).toContain("changes");
    expect(jobs["node-plugins"]["runs-on"]).toBe(HOSTED_RUNNER);
    expect(jobs["node-plugins"].strategy.matrix.unit).toContain(
      "needs.changes.outputs.node_units",
    );
    expect(jobs.test.needs).toBeUndefined();
  });

  it("runs the rust checks for a change under the app's Rust crate or the Rust scanner only", () => {
    for (const file of [
      "packages/app/src-tauri/Cargo.lock",
      "packages/app/src-tauri/src/main.rs",
      "packages/scanners/rust/Cargo.toml",
    ]) {
      expect(decide("pull_request", [file], UNITS).rust, file).toBe(true);
    }

    for (const file of ["packages/app/src/main.ts", "packages/cli/src/a.ts"]) {
      expect(decide("pull_request", [file], UNITS).rust, file).toBe(false);
    }
  });

  it("builds a release unit on the runner ci-changes picks for it", () => {
    const jobs = parse(
      readFileSync(`${ROOT}.github/workflows/build-plugin.yml`, "utf8"),
    ).jobs;

    expect(jobs.runner["runs-on"]).toBe(HOSTED_RUNNER);
    expect(jobs.runner.steps.map((step) => step.run).join("\n")).toContain(
      "tools/scripts/ci-changes.mjs runner",
    );
    expect(jobs.build.needs).toBe("runner");
    expect(jobs.build["runs-on"]).toBe(
      ["$", "{{ fromJSON(needs.runner.outputs.runs-on) }}"].join(""),
    );
  });

  it("runs the app check on a hosted runner and only the Rust job on macOS, gated on the changes job", () => {
    const jobs = parse(
      readFileSync(`${ROOT}.github/workflows/app.yml`, "utf8"),
    ).jobs;

    expect(jobs.changes["runs-on"]).toBe("ubuntu-latest");
    expect(jobs.check["runs-on"]).toBe("ubuntu-latest");
    expect(jobs.check.needs).toContain("changes");
    expect(jobs.rust["runs-on"]).toEqual(["self-hosted", "macOS", "ARM64"]);
    expect(jobs.rust.needs).toContain("changes");
    expect(jobs.rust.if).toBe("needs.changes.outputs.rust == 'true'");

    const selfHosted = Object.entries(jobs)
      .filter(([, job]) => job["runs-on"] !== "ubuntu-latest")
      .map(([name]) => name);

    expect(selfHosted).toEqual(["rust"]);
  });
});
