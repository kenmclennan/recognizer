import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import type { FindingsFile } from "./helpers.js";
import {
  ensureBuilt,
  HAS_UV,
  KINDS,
  REPO,
  scanned,
  sense,
  world,
} from "./helpers.js";

const COMMAND = "recognizer-sense-structural";

function committedVersion(): string {
  return JSON.parse(
    readFileSync(join(REPO, "packages/sensor-structure/package.json"), "utf8"),
  ).version;
}

function ran(program: string, args: string[], env = process.env) {
  const result = spawnSync(program, args, { encoding: "utf8", env });

  if (result.status !== 0) {
    throw new Error(
      `${program} ${args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`,
    );
  }

  return result.stdout;
}

describe.skipIf(!HAS_UV)("the built structural archive", () => {
  beforeAll(ensureBuilt, 120_000);

  it("the built archive writes the findings the in-tree plugin writes from a folder outside the repository", () => {
    const version = committedVersion();
    const out = makeTempDir("structural-archive-out-");
    const extracted = makeTempDir("structural-archive-extracted-");
    const archive = ran("node", [
      join(REPO, "tools/scripts/build-plugin.mjs"),
      "sense-structural",
      version,
      out,
    ]).trim();

    ran("tar", ["-xzf", archive, "-C", extracted]);

    const box = world();
    const at = scanned(box);

    expect(
      ran(join(extracted, "bin", COMMAND), ["--version"], box.env).trim(),
    ).toBe(version);

    const output = join(makeTempDir("structural-archive-run-"), "out.json");

    ran(
      join(extracted, "bin", COMMAND),
      [
        "run",
        "--repository",
        at.repository,
        "--commit",
        at.commit,
        "--output",
        output,
      ],
      box.env,
    );

    const written: FindingsFile = JSON.parse(readFileSync(output, "utf8"));
    const kinds = new Set(written.findings.map((finding) => finding.kind));

    for (const kind of KINDS) {
      expect(kinds.has(kind), `the archive reports no ${kind} finding`).toBe(
        true,
      );
    }

    expect(written.sensor.name).toBe("structural");
    expect(written.sensor.version).toBe(version);

    const inTree = sense(box, at).document;

    expect(written.findings.map((finding) => finding.id).sort()).toEqual(
      (inTree?.findings ?? []).map((finding) => finding.id).sort(),
    );
  }, 600_000);
});
