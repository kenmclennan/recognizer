import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "./temp-dirs.mjs";
import { findUnit, loadUnits } from "./units.mjs";
import {
  pluginCommands,
  verifyBin,
  verifyClosure,
  verifyPlugins,
} from "./verify-plugin.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const UNITS = loadUnits(ROOT);
const sensors = findUnit(UNITS, "sensors");

function fakeRecognizer(failing = [], message = "") {
  const dir = makeTempDir("verify-plugin-");
  const path = join(dir, "recognizer");

  writeFileSync(
    path,
    [
      "#!/bin/sh",
      'case "$1 $2" in "plugin check") ;; *) exit 9 ;; esac',
      `case "$(basename "$3")" in ${failing.map((name) => `${name}) echo "${message}" >&2; exit 1 ;;`).join(" ")} esac`,
      "exit 0",
      "",
    ].join("\n"),
  );
  chmodSync(path, 0o755);

  return [path];
}

describe("verifyPlugins", () => {
  it("runs plugin check on a unit's commands and not on recognizer", () => {
    expect(pluginCommands(sensors)).toEqual([
      "recognizer-sense-crap",
      "recognizer-sense-mutation",
    ]);
    expect(pluginCommands(findUnit(UNITS, "scan-rust"))).toEqual([
      "recognizer-scan-rust",
    ]);
  });

  it("passes when every command conforms", () => {
    expect(() => verifyPlugins("/x", sensors, fakeRecognizer())).not.toThrow();
  });

  it("fails naming each command that does not conform", () => {
    expect(() =>
      verifyPlugins(
        "/x",
        sensors,
        fakeRecognizer(["recognizer-sense-mutation", "recognizer-sense-crap"]),
      ),
    ).toThrow(
      "plugin check failed for: recognizer-sense-crap, recognizer-sense-mutation",
    );
  });

  it("prints the output of each failing plugin check", () => {
    expect(() =>
      verifyPlugins(
        "/x",
        sensors,
        fakeRecognizer(["recognizer-sense-mutation"], "grammar missing"),
      ),
    ).toThrow("--- recognizer-sense-mutation\ngrammar missing");
  });
});

describe("verifyBin", () => {
  it("names a command the archive lacks", () => {
    const dir = makeTempDir("verify-bin-");

    mkdirSync(join(dir, "bin"));
    writeFileSync(join(dir, "bin/recognizer-sense-crap"), "#!/bin/sh\n");
    chmodSync(join(dir, "bin/recognizer-sense-crap"), 0o755);

    expect(() => verifyBin(dir, sensors)).toThrow(
      /recognizer-sense-mutation is missing or not executable/,
    );
  });
});

describe("verifyClosure", () => {
  const structural = findUnit(UNITS, "sense-structural");
  const lock = {
    packages: {
      "": {},
      "packages/sensor-structure": {
        dependencies: { recognizer: "*", "@recognizer/core": "*", ajv: "^8" },
      },
      "packages/cli": { dependencies: { "@recognizer/core": "*", yaml: "^2" } },
      "packages/core": { dependencies: {} },
      "node_modules/recognizer": { link: true, resolved: "packages/cli" },
      "node_modules/@recognizer/core": {
        link: true,
        resolved: "packages/core",
      },
      "node_modules/ajv": { version: "8.0.0" },
      "node_modules/yaml": { version: "2.0.0" },
    },
  };

  function layout(extra = {}, without = []) {
    const dir = makeTempDir("verify-closure-");
    const packages = {
      "node_modules/recognizer-sense-structure": "0.1.0",
      "node_modules/recognizer": "0.1.0",
      "node_modules/@recognizer/core": "0.1.0",
      "node_modules/ajv": "8.0.0",
      "node_modules/yaml": "2.0.0",
      ...extra,
    };

    for (const [path, version] of Object.entries(packages)) {
      if (without.includes(path)) {
        continue;
      }

      mkdirSync(join(dir, path), { recursive: true });
      writeFileSync(
        join(dir, path, "package.json"),
        JSON.stringify({ name: path, version }),
      );
    }

    return dir;
  }

  it("passes the structural layout of own, vendored and closure packages", () => {
    expect(() => verifyClosure(layout(), structural, lock)).not.toThrow();
  });

  it("fails naming a closure package that is missing", () => {
    expect(() =>
      verifyClosure(layout({}, ["node_modules/yaml"]), structural, lock),
    ).toThrow(/node_modules\/yaml/);
  });

  it("fails naming a third-party package outside the closure", () => {
    expect(() =>
      verifyClosure(
        layout({ "node_modules/stray": "1.0.0" }),
        structural,
        lock,
      ),
    ).toThrow(/node_modules\/stray/);
  });
});
