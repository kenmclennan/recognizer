import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  expectedRegistrationFiles,
  fencedBlock,
  INSTALL_COMMANDS,
  missingPluginCommands,
  registrationFiles,
  servedInputs,
  UNINSTALL_COMMANDS,
} from "./tap-smoke.mjs";
import { makeTempDir } from "./temp-dirs.mjs";
import { allFormulae, loadUnits } from "./units.mjs";

const README = readFileSync(
  fileURLToPath(new URL("../../README.md", import.meta.url)),
  "utf8",
);

const names = [
  "recognizer-plugins",
  ...allFormulae(
    loadUnits(fileURLToPath(new URL("../..", import.meta.url))),
  ).map((one) => one.formula),
].join(" ");

describe("the commands tap-smoke runs", () => {
  it("equal the first sh block of the README's Install section", () => {
    expect(fencedBlock(README, "Install")).toEqual(INSTALL_COMMANDS);
  });

  it("equal the first sh block of the README's Uninstall section", () => {
    expect(fencedBlock(README, "Uninstall")).toEqual(UNINSTALL_COMMANDS);
    expect(UNINSTALL_COMMANDS).toEqual([
      "recognizer agents uninstall",
      "brew uninstall --cask kenmclennan/tap/recognizer",
      "brew list --formula | grep '^recognizer-' | xargs brew uninstall --ignore-dependencies",
      "brew autoremove",
    ]);
  });

  it("names no formula, so a formula the cask removal already autoremoved cannot fail it", () => {
    const named = fencedBlock(README, "Uninstall").filter((command) =>
      names.split(" ").some((formula) => command.includes(formula)),
    );

    expect(named).toEqual([]);
  });

  it("fails when a section or its block is absent", () => {
    expect(() => fencedBlock("# x\n\n## Install\n\ntext\n", "Install")).toThrow(
      /no sh block/,
    );
    expect(() => fencedBlock("# x\n", "Uninstall")).toThrow(
      /no Uninstall section/,
    );
  });
});

describe("missingPluginCommands", () => {
  const listing = JSON.stringify([
    {
      kind: "scanner",
      name: "python",
      command: "/opt/bin/recognizer-scan-python",
    },
    { kind: "sensor", name: "crap", command: "/opt/bin/recognizer-sense-crap" },
  ]);

  it("names nothing when every command is a listed plugin's command", () => {
    expect(
      missingPluginCommands(listing, [
        "recognizer-scan-python",
        "recognizer-sense-crap",
      ]),
    ).toEqual([]);
  });

  it("names a command no plugin has, not one that only shares a prefix", () => {
    expect(
      missingPluginCommands(listing, [
        "recognizer-scan",
        "recognizer-sense-crap",
        "recognizer-scan-rust",
      ]),
    ).toEqual(["recognizer-scan", "recognizer-scan-rust"]);
  });
});

describe("the registration files the smoke checks", () => {
  const nine = expectedRegistrationFiles(
    allFormulae(loadUnits(fileURLToPath(new URL("../..", import.meta.url)))),
  );

  it("registrationFiles lists the registration files", () => {
    const folder = makeTempDir("tap-smoke-registrations-");

    mkdirSync(folder, { recursive: true });

    for (const name of [
      "sensor-mutation.json",
      "scanner-rust.json",
      "a.json",
      "note.txt",
    ]) {
      writeFileSync(join(folder, name), "{}");
    }

    expect(registrationFiles(folder)).toEqual([
      "a.json",
      "scanner-rust.json",
      "sensor-mutation.json",
    ]);
    expect(registrationFiles(join(folder, "absent"))).toEqual([]);
  });

  it("the expected registration files are the nine units.json names", () => {
    expect(nine).toEqual([
      "describer-claude.json",
      "scanner-csharp.json",
      "scanner-kotlin.json",
      "scanner-python.json",
      "scanner-rust.json",
      "scanner-typescript.json",
      "sensor-crap.json",
      "sensor-mutation.json",
      "sensor-structure.json",
    ]);
  });

  it("a folder holding eight of the nine differs from the expected nine", () => {
    const folder = makeTempDir("tap-smoke-eight-");

    mkdirSync(folder, { recursive: true });

    for (const name of nine.slice(1)) {
      writeFileSync(join(folder, name), "{}");
    }

    expect(registrationFiles(folder)).toHaveLength(8);
    expect(registrationFiles(folder)).not.toEqual(nine);
  });
});

describe("servedInputs", () => {
  const ROOT = fileURLToPath(new URL("../..", import.meta.url));

  function layout(unitsPath, folder, formulae, { sample = true } = {}) {
    const root = makeTempDir("tap-smoke-served-");

    mkdirSync(join(root, folder), { recursive: true });
    mkdirSync(join(root, unitsPath, ".."), { recursive: true });
    writeFileSync(join(root, "README.md"), "# served\n");

    if (sample) {
      mkdirSync(join(root, "fixtures/python/sample"), { recursive: true });
      writeFileSync(join(root, "fixtures/python/sample/a.py"), "x = 1\n");
    }

    writeFileSync(
      join(root, unitsPath),
      JSON.stringify({
        units: [
          {
            unit: "scan-python",
            folder,
            runtime: null,
            formulae,
          },
        ],
      }),
    );

    return root;
  }

  const bare = [
    { formula: "recognizer-scan-python", command: "a", desc: "d" },
    { formula: "recognizer-scan-rust", command: "b", desc: "d" },
  ];
  const named = [
    {
      formula: "recognizer-scan-python",
      kind: "scanner",
      name: "python",
      command: "a",
      desc: "d",
    },
    {
      formula: "recognizer-scan-rust",
      kind: "scanner",
      name: "rust",
      command: "b",
      desc: "d",
    },
  ];

  it("servedInputs reads a root laid out as v0.1.253 is", () => {
    const root = layout("packaging/units.json", "scanners/python", bare);
    const inputs = servedInputs(root);

    expect(inputs.registers).toBe(false);
    expect(allFormulae(inputs.units)).toHaveLength(2);
    expect(inputs.readme).toBe("# served\n");
    expect(inputs.sample).toBe(join(root, "fixtures/python/sample"));
  });

  it("servedInputs reads a root laid out as main is", () => {
    const root = layout(
      "tools/packaging/units.json",
      "packages/scanners/python",
      named,
    );
    const inputs = servedInputs(root);

    expect(inputs.registers).toBe(true);
    expect(allFormulae(inputs.units)).toHaveLength(2);
  });

  it("servedInputs reads this checkout", () => {
    const inputs = servedInputs(ROOT);

    expect(inputs.registers).toBe(true);
    expect(allFormulae(inputs.units)).toHaveLength(9);
  });

  it("servedInputs prefers tools/packaging/units.json when both exist", () => {
    const root = layout(
      "tools/packaging/units.json",
      "packages/scanners/python",
      named,
    );

    mkdirSync(join(root, "packaging"), { recursive: true });
    writeFileSync(join(root, "packaging/units.json"), "not json");

    expect(servedInputs(root).registers).toBe(true);
  });

  it("servedInputs refuses a root with no units file", () => {
    const root = makeTempDir("tap-smoke-empty-");

    expect(() => servedInputs(root)).toThrow(
      /tools\/packaging\/units\.json or packaging\/units\.json/,
    );
  });

  it("servedInputs refuses a mixed units file", () => {
    const root = layout("tools/packaging/units.json", "packages/x", [
      named[0],
      bare[1],
    ]);

    expect(() => servedInputs(root)).toThrow(
      /formula recognizer-scan-rust has a kind outside/,
    );
  });

  it("servedInputs refuses a root with no sample", () => {
    const root = layout("packaging/units.json", "scanners/python", bare, {
      sample: false,
    });

    expect(() => servedInputs(root)).toThrow(/fixtures\/python\/sample/);
  });
});
