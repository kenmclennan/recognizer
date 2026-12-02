import { spawnSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { REPO } from "../helpers.js";
import { registerShim, useRegisteredShims } from "../plugin-registry-shim.js";
import { requirePythonScannerVenv } from "../sensors-venv.js";

const BIN = join(REPO, "packages/cli/dist/bin.js");
const STRUCTURE_BIN = join(REPO, "packages/sensor-structure/dist/bin.js");
const PYTHON = join(
  REPO,
  "packages/scanners/python/.venv/bin/recognizer-scan-python",
);

let release: () => void = () => {};

beforeAll(() => {
  requirePythonScannerVenv(REPO);

  const directory = makeTempDir("recognizer-check-scan-plugin-");
  const shim = join(directory, "recognizer-sense-structure");

  writeFileSync(shim, `#!/bin/sh\nexec node "${STRUCTURE_BIN}" "$@"\n`);
  chmodSync(shim, 0o755);
  registerShim(shim);
  registerShim(PYTHON);

  release = useRegisteredShims(directory, dirname(PYTHON));
});

afterAll(() => release());

function fixture(name: string): string {
  return join(REPO, "fixtures", name);
}

function expected(name: string, file: string) {
  return JSON.parse(readFileSync(join(fixture(name), file), "utf8"));
}

function checked(name: string, policy: boolean) {
  const child = spawnSync(
    process.execPath,
    [
      BIN,
      "check",
      "--scan",
      join(fixture(name), "scan.json"),
      ...(policy
        ? ["--policy", join(fixture(name), ".recognizer/policy.yaml")]
        : []),
    ],
    { encoding: "utf8", cwd: fixture(name) },
  );
  const document = JSON.parse(child.stdout);

  delete document.partly_checked;
  delete document.unknown_files;

  if (document.baseline !== undefined) {
    delete document.baseline.path;
  }

  return { status: child.status, document, stderr: child.stderr };
}

describe("check --scan runs the real plugin over a staged scan", () => {
  it("matches fixtures/check/expected.json and exits 1 on new violations", () => {
    const { status, document } = checked("check", true);

    expect(status).toBe(1);
    expect(document).toEqual(expected("check", "expected.json"));
    expect(document.measured).toBe(true);
    expect(document.not_measured).toEqual([]);
    expect(document.violations).toHaveLength(4);
    expect(document.warnings).toHaveLength(3);
    expect(document.metrics).toHaveLength(8);
    expect(document.folder_metrics).toHaveLength(6);
  });

  it("matches the uses-form fixture", () => {
    const { status, document } = checked("check-uses", true);

    expect(status).toBe(1);
    expect(document).toEqual(expected("check-uses", "expected.json"));
  });

  it("matches the warnings fixture with and without a policy", () => {
    const withPolicy = checked("check-warnings", true);
    const without = checked("check-warnings", false);

    expect(withPolicy.status).toBe(0);
    expect(withPolicy.document).toEqual(
      expected("check-warnings", "expected-policy.json"),
    );
    expect(without.status).toBe(0);
    expect(without.document).toEqual(
      expected("check-warnings", "expected-no-policy.json"),
    );
  });
});
