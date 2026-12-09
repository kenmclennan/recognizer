import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { decide } from "./ci-changes.mjs";
import { allFormulae, loadUnits, parseUnits } from "./units.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const UNITS = loadUnits(ROOT);
const FORMULAE = allFormulae(UNITS);

function workflows() {
  const dir = join(ROOT, ".github/workflows");

  return readdirSync(dir)
    .filter((name) => name.endsWith(".yml"))
    .map((name) => ({
      name,
      text: readFileSync(join(dir, name), "utf8"),
    }));
}

function declaredName(text) {
  return /^name:\s*(\S+)/m.exec(text)[1];
}

function pullRequestPaths(text) {
  const push = /^ {2}pull_request:\n([\s\S]*?)(?=^ {2}\S|^\S|(?![\s\S]))/m.exec(
    text,
  );
  const paths = /^ {4}paths:\n((?: {6}- .*\n)+)/m.exec(push?.[1] ?? "");

  return (paths?.[1] ?? "")
    .split("\n")
    .map((line) => line.replace(/^ {6}- /, "").trim())
    .filter((line) => line !== "");
}

describe("tools/packaging/units.json", () => {
  it("holds eight units and nine formulae named by the design", () => {
    expect(UNITS.map(({ unit }) => unit)).toEqual([
      "scan-python",
      "scan-typescript",
      "scan-kotlin",
      "scan-csharp",
      "scan-rust",
      "sensors",
      "sense-structure",
      "describe-claude",
    ]);
    expect(FORMULAE.map(({ formula }) => formula).sort()).toEqual([
      "recognizer-describe-claude",
      "recognizer-scan-csharp",
      "recognizer-scan-kotlin",
      "recognizer-scan-python",
      "recognizer-scan-rust",
      "recognizer-scan-typescript",
      "recognizer-sense-crap",
      "recognizer-sense-mutation",
      "recognizer-sense-structure",
    ]);
  });

  it("names a CI workflow for every unit whose push paths hold the unit's folder", () => {
    for (const { unit, folder, ci_workflow: ci } of UNITS) {
      const match = workflows().find(({ text }) => declaredName(text) === ci);

      expect(match, `${unit}: no workflow named ${ci}`).toBeDefined();
      expect(
        pullRequestPaths(match.text),
        `${unit}: ${ci} pull request paths`,
      ).toContain(`${folder}/**`);
    }
  });

  it("has no release-<unit> workflow, because release.yml releases every unit listed here", () => {
    const release = workflows().find(({ name }) => name === "release.yml");

    expect(release.text).toContain("release-train.mjs");

    for (const { unit } of UNITS) {
      expect(
        workflows().find(({ name }) => name === `release-${unit}.yml`),
        `release-${unit}.yml`,
      ).toBeUndefined();
    }
  });

  it("hands build-plugin.yml's meta.json step the shell variable it sets", () => {
    const build = workflows().find(({ name }) => name === "build-plugin.yml");
    const step =
      /- name: Record what was built\n[\s\S]*?(?=\n {6}- name:)/.exec(
        build.text,
      )[0];
    const assigned = /^\s*(\w+)=\$\(cat declared-scan-schema\.txt\)/m.exec(
      step,
    )[1];

    expect(step).toContain(`DECLARED="$${assigned}"`);
  });

  it("matches the plugins matrices of check.yml", () => {
    const check = workflows().find(({ name }) => name === "check.yml").text;
    const macos =
      /^ {2}plugins:[\s\S]*?unit:\s*\$\{\{\s*fromJSON\(needs\.changes\.outputs\.macos_units\)\s*\}\}/m.exec(
        check,
      );
    const node =
      /^ {2}node-plugins:[\s\S]*?unit:\s*\$\{\{\s*fromJSON\(needs\.changes\.outputs\.node_units\)\s*\}\}/m.exec(
        check,
      );
    const decided = decide("push", [], UNITS);

    expect(macos).not.toBeNull();
    expect(node).not.toBeNull();
    expect([...decided.node_units, ...decided.macos_units].sort()).toEqual(
      UNITS.map(({ unit }) => unit).sort(),
    );
  });

  it("equals the sensors in the packaging units", () => {
    const names = JSON.parse(
      readFileSync(join(ROOT, "fixtures/sensors/shipped.json"), "utf8"),
    );
    const shipped = names.map((name) => `recognizer-sense-${name}`);
    const sensors = FORMULAE.filter(({ unit }) => unit === "sensors").map(
      ({ formula }) => formula,
    );

    expect(shipped.length).toBeGreaterThan(0);
    expect(sensors.sort()).toEqual([...new Set(shipped)].sort());
  });

  it("states each plugin's install line as a brew upgrade or install of its own formula", () => {
    const files = {
      "scan-python":
        "packages/scanners/python/src/recognizer_scan_python/manifest.py",
      "scan-kotlin":
        "packages/scanners/kotlin/src/recognizer_scan_kotlin/manifest.py",
      "scan-csharp":
        "packages/scanners/csharp/src/recognizer_scan_csharp/manifest.py",
      "scan-typescript": "packages/scanners/typescript/src/manifest.ts",
      "scan-rust": "packages/scanners/rust/src/manifest.rs",
      "describe-claude": "packages/describers/claude/src/manifest.ts",
      sensors: "packages/sensors/src/recognizer_sensors/manifest.py",
      "sense-structure": "packages/sensor-structure/src/manifest.ts",
    };

    for (const { unit, formula } of FORMULAE) {
      const text = readFileSync(join(ROOT, files[unit]), "utf8").replace(
        /"\s*\n\s*"/g,
        "",
      );

      if (unit === "sensors") {
        expect(text).toContain("kenmclennan/tap/recognizer-sense-");
        continue;
      }

      expect(text).toContain(`kenmclennan/tap/${formula}`);
    }
  });
});

describe("units.json registration names", () => {
  const committed = readFileSync(
    join(ROOT, "tools/packaging/units.json"),
    "utf8",
  );

  function edited(change) {
    const json = JSON.parse(committed);

    expect(() => parseUnits(committed, ROOT)).not.toThrow();
    change(json.units);

    return JSON.stringify(json);
  }

  it("units.json names each formula's registration kind and name", () => {
    expect(
      FORMULAE.map(({ formula, kind, name }) => [formula, kind, name]).sort(),
    ).toEqual(
      [
        ["recognizer-scan-python", "scanner", "python"],
        ["recognizer-scan-typescript", "scanner", "typescript"],
        ["recognizer-scan-kotlin", "scanner", "kotlin"],
        ["recognizer-scan-csharp", "scanner", "csharp"],
        ["recognizer-scan-rust", "scanner", "rust"],
        ["recognizer-sense-crap", "sensor", "crap"],
        ["recognizer-sense-mutation", "sensor", "mutation"],
        ["recognizer-sense-structure", "sensor", "structure"],
        ["recognizer-describe-claude", "describer", "claude"],
      ].sort(),
    );
  });

  it.each([
    ["a string", "packages/cli"],
    ["an array holding a number", ["packages/cli", 3]],
  ])("parseUnits rejects an inputs list that is %s", (_, inputs) => {
    const text = edited((units) => {
      units[0].inputs = inputs;
    });

    expect(() => parseUnits(text, ROOT)).toThrow(/has an invalid inputs list/);
  });

  it("parseUnits rejects an inputs list naming a missing folder", () => {
    const text = edited((units) => {
      units[0].inputs = ["packages/absent"];
    });

    expect(() => parseUnits(text, ROOT)).toThrow(
      /names an input that does not exist: packages\/absent/,
    );
  });

  it("parseUnits accepts the committed inputs list", () => {
    const unit = UNITS.find((entry) => entry.unit === "sense-structure");

    expect(unit.inputs).toEqual(["packages/cli", "packages/core"]);
  });

  it("parseUnits rejects a bad kind", () => {
    const text = edited((units) => {
      units[0].formulae[0].kind = "plugin";
    });

    expect(() => parseUnits(text, ROOT)).toThrow(
      /formula recognizer-scan-python has a kind outside/,
    );
  });

  it("parseUnits rejects a bad name", () => {
    for (const name of ["Python", "a".repeat(65)]) {
      const text = edited((units) => {
        units[0].formulae[0].name = name;
      });

      expect(() => parseUnits(text, ROOT)).toThrow(
        /formula recognizer-scan-python has an invalid name/,
      );
    }
  });

  it("parseUnits rejects a repeated kind and name", () => {
    const text = edited((units) => {
      units[1].formulae[0].name = units[0].formulae[0].name;
    });

    expect(() => parseUnits(text, ROOT)).toThrow(
      /formula recognizer-scan-typescript repeats the kind and name scanner-python/,
    );
  });
});

describe("parseUnits", () => {
  const unit = {
    unit: "x",
    folder: "packages/cli",
    ci_workflow: "x",
    runtime: null,
    formulae: [
      { formula: "f", kind: "sensor", name: "f", command: "f", desc: "d" },
    ],
  };

  function text(...units) {
    return JSON.stringify({ units });
  }

  it("parseUnits registers false skips only the kind and name checks", () => {
    const bare = {
      ...unit,
      formulae: [{ formula: "f", command: "f", desc: "d" }],
    };
    const options = { registers: false };

    expect(() => parseUnits(text(bare), ROOT)).toThrow(/kind outside/);
    expect(parseUnits(text(bare), ROOT, options)).toHaveLength(1);

    const twice = {
      ...bare,
      unit: "y",
      formulae: [{ formula: "f", command: "g", desc: "d" }],
    };
    const sameCommand = {
      ...bare,
      unit: "y",
      formulae: [{ formula: "g", command: "f", desc: "d" }],
    };

    expect(() => parseUnits(text(bare, twice), ROOT, options)).toThrow(
      /formula f is listed twice/,
    );
    expect(() => parseUnits(text(bare, sameCommand), ROOT, options)).toThrow(
      /command f is listed twice/,
    );
    expect(() =>
      parseUnits(text({ ...bare, folder: "no/such/folder" }), ROOT, options),
    ).toThrow(/names a folder that does not exist/);
  });

  it("accepts a well-formed file", () => {
    expect(parseUnits(text(unit), ROOT)).toHaveLength(1);
  });

  it("refuses a duplicate formula name, naming it", () => {
    const other = {
      ...unit,
      unit: "y",
      formulae: [
        { formula: "f", kind: "sensor", name: "g", command: "g", desc: "d" },
      ],
    };

    expect(() => parseUnits(text(unit, other), ROOT)).toThrow(
      /formula f is listed twice/,
    );
  });

  it("refuses a missing folder, naming the unit", () => {
    expect(() =>
      parseUnits(text({ ...unit, folder: "no/such/folder" }), ROOT),
    ).toThrow(/unit x names a folder that does not exist: no\/such\/folder/);
  });

  it("refuses a runtime that is neither a string nor null, naming the unit", () => {
    expect(() => parseUnits(text({ ...unit, runtime: 3 }), ROOT)).toThrow(
      /unit x has a runtime that is neither a string nor null/,
    );
  });
});
