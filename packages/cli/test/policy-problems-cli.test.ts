import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { run } from "../src/cli.js";
import { REPO } from "./helpers.js";
import { fakeIo, hashedScan, mountedModules, ROOT } from "./scan-helpers.js";

const COMMIT = "abc123";
const checkScan = JSON.parse(
  readFileSync(join(REPO, "fixtures/check/scan.json"), "utf8"),
);
const STALE = "entry:\n  - shop/main.py\n  - nowhere/**\n";
const COVERING = "entry:\n  - shop/main.py\n";
const POLICY = `${ROOT}/.recognizer/policy.yaml`;

function problemLines(err: string): string[] {
  return err.split("\n").filter((line) => line.startsWith("warning: "));
}

describe("policy problems on check --scan", () => {
  async function checkScan_(policy: string) {
    const fake = fakeIo({
      files: {
        "x.json": JSON.stringify(checkScan),
        "p.yaml": policy,
        "baselines/violations.json": JSON.stringify({
          schema_version: 1,
          violations: [],
        }),
      },
    });
    const code = await run(
      ["check", "--scan", "x.json", "--policy", "p.yaml"],
      fake.io,
    );

    return { code, out: fake.out(), err: fake.err() };
  }

  it("prints the stale entry on stderr and keeps the exit code", async () => {
    const stale = await checkScan_(STALE);
    const covered = await checkScan_(COVERING);
    const lines = problemLines(stale.err);

    expect(lines).toContain(
      "warning: p.yaml: policy entry nowhere/** matches no scanned file",
    );
    expect(stale.code).toBe(covered.code);
    expect(problemLines(covered.err)).toEqual([]);
  });

  it("keeps policy problems out of stdout and out of the warnings count", async () => {
    const stale = await checkScan_(STALE);
    const covered = await checkScan_(COVERING);
    const warnings = (out: string) => JSON.parse(out).warnings;
    const count = (err: string) => err.match(/^warnings: (\d+)$/m)?.[1];

    expect(JSON.stringify(warnings(stale.out))).not.toContain("policy_drift");
    expect(warnings(stale.out)).toEqual(warnings(covered.out));
    expect(count(stale.err)).toBe(count(covered.err));
  });
});

describe("policy problems on check in repository mode", () => {
  function repository(policy: string) {
    const fake = fakeIo({
      commit: COMMIT,
      files: {
        [`${ROOT}/shop/a.py`]: "",
        ...mountedModules(checkScan),
        [`${ROOT}/.recognizer/cache/scan.python.json`]: JSON.stringify(
          hashedScan(checkScan, COMMIT),
        ),
        [POLICY]: policy,
      },
    });
    const code = run(["check", "--json", "--repository", ROOT], fake.io);

    return { code, out: fake.out(), err: fake.err() };
  }

  it("prints the policy problem naming the policy file, with the exit code of a covering policy", () => {
    const stale = repository(STALE);
    const covered = repository(COVERING);
    const lines = problemLines(stale.err);

    expect(lines).toContain(
      `warning: ${POLICY}: policy entry nowhere/** matches no scanned file`,
    );
    expect(stale.code).toBe(covered.code);
    expect(problemLines(covered.err)).toEqual([]);
    expect(JSON.stringify(JSON.parse(stale.out).warnings)).not.toContain(
      "policy_drift",
    );
  });
});
