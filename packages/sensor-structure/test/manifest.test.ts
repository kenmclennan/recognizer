import { spawnSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { PROTOCOL } from "../src/manifest.js";
import { BIN, CLI, REPO } from "./helpers.js";

const validate = new Ajv2020({ allErrors: true }).compile(
  JSON.parse(readFileSync(join(REPO, "schema/manifest.schema.json"), "utf8")),
);

function printed() {
  const result = spawnSync(process.execPath, [BIN, "manifest"], {
    cwd: makeTempDir("structural-manifest-"),
    encoding: "utf8",
  });

  expect(result.status).toBe(0);
  expect(result.stderr).toBe("");

  return JSON.parse(result.stdout);
}

describe("the manifest verb", () => {
  it("holds the protocol of schema/protocol.json", () => {
    expect(
      JSON.parse(readFileSync(join(REPO, "schema/protocol.json"), "utf8")),
    ).toEqual({ protocol: PROTOCOL });
  });

  it("validates against the manifest schema", () => {
    expect(validate(printed()), JSON.stringify(validate.errors)).toBe(true);
  });

  it("declares long_function_limit 20 and huge_function_limit 50", () => {
    const manifest = printed();

    expect(manifest).toMatchObject({
      kind: "sensor",
      name: "structural",
      check: true,
      long_running: true,
      units: ["modules"],
      runs_tests: false,
      scoped: false,
      findings: [],
    });
    expect(manifest.settings).toEqual([
      expect.objectContaining({
        key: "long_function_limit",
        type: "integer",
        default: 20,
        minimum: 1,
      }),
      expect.objectContaining({
        key: "huge_function_limit",
        type: "integer",
        default: 50,
        minimum: 1,
      }),
    ]);
  });

  it("exits 2 on a first argument that is not a verb", () => {
    const result = spawnSync(process.execPath, [BIN, "measure"], {
      encoding: "utf8",
    });

    expect(result.status).toBe(2);
  });

  it("passes recognizer plugin check", () => {
    const bin = makeTempDir("structural-bin-");
    const registry = makeTempDir("structural-registry-");
    const settings = makeTempDir("structural-settings-");
    const shim = join(bin, "recognizer-sense-structural");

    writeFileSync(shim, `#!/bin/sh\nexec ${process.execPath} ${BIN} "$@"\n`);
    chmodSync(shim, 0o755);
    writeFileSync(
      join(registry, "sensor-structural.json"),
      `${JSON.stringify({
        registration_version: 1,
        kind: "sensor",
        name: "structural",
        command: [shim],
        manifest: [shim, "manifest"],
        source: "user",
      })}\n`,
    );

    const result = spawnSync(
      process.execPath,
      [CLI, "plugin", "check", "recognizer-sense-structural"],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          RECOGNIZER_APP_CONFIG_DIR: settings,
          RECOGNIZER_PLUGIN_DIRS: `:${registry}`,
          PATH: `${bin}${delimiter}${process.env.PATH}`,
        },
      },
    );

    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
  });
});
