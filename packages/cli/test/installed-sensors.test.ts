import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  type InstalledRead,
  InstalledSensors,
  RegisteredSensors,
  RequestedSensors,
  SensorShortForms,
} from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { type Config, parseConfig } from "../src/config-parse.js";
import { InputError } from "../src/errors.js";
import { SCAN_SCHEMA_VERSION } from "../src/scan.js";
import { REPO } from "./helpers.js";
import {
  exampleManifest,
  readExamples,
  readRegisteredExamples,
} from "./installed-read.js";
import { documentValidators } from "./support/index.js";

const expandShortForms = (entries: Record<string, unknown> | undefined) =>
  new SensorShortForms(entries).expanded();

const isScoped = (command: readonly string[], read: InstalledRead) =>
  new InstalledSensors(read).isScoped(command);

const runsTests = (command: readonly string[], read: InstalledRead) =>
  new InstalledSensors(read).runsTests(command);

const receivesSuites = (name: string, read: InstalledRead) =>
  new InstalledSensors(read).receivesSuites(name);

const withSuiteSettings = (
  command: string[],
  read: InstalledRead,
  suites: readonly unknown[] | undefined,
) =>
  new InstalledSensors(read).withSuiteSettings(command, suites, (text) =>
    documentValidators.parse(text),
  );

function registrationsOf(
  config: Config,
): { name: string; command: string[]; manifest: string[] }[] {
  return Object.entries(config.sensors() ?? {}).flatMap(([name, entry]) => {
    const command = (entry as { command?: string[] }).command;

    return name === "structure" || command === undefined
      ? []
      : [{ name, command, manifest: [command[0] as string, "manifest"] }];
  });
}

function selectedWithExamples(
  registered: { name: string; command: string[]; manifest?: string[] }[],
  suites?: readonly unknown[],
) {
  const reader = (words: readonly string[]) => {
    const name = (words[0] as string).replace("recognizer-sense-", "");

    return {
      ok: true as const,
      manifest:
        name === "mine"
          ? { ...exampleManifest("crap"), name, runs_tests: false }
          : exampleManifest(name),
    };
  };
  const read = new InstalledSensors(readExamples()).withRegistered(
    new RegisteredSensors(registered).read(reader),
  );

  return new RequestedSensors("all").from(registered).map((one) => ({
    ...one,
    command: withSuiteSettings(one.command, read, suites),
  }));
}

const command = (settings: string) => [
  "recognizer-sense-crap",
  "run",
  "--repository",
  "{repository}",
  "--commit",
  "{commit}",
  "--output",
  "{output}",
  "--settings",
  settings,
];

describe("expandShortForms for crap", () => {
  it("puts the settings JSON last", () => {
    const expanded = new SensorShortForms({
      crap: { threshold: 20 },
    }).expanded() as { crap: { command: string[] } };

    expect(expanded.crap.command[0]).toBe("recognizer-sense-crap");
    expect(expanded.crap.command[1]).toBe("run");
    expect(expanded.crap.command.at(-1)).toBe('{"threshold":20}');
  });
});

describe("expandShortForms for thresholds", () => {
  it("carries the mapping as the settings JSON", () => {
    const expanded = new SensorShortForms({
      crap: { coverage_limit: 0.7 },
    }).expanded() as {
      crap: { command: string[] };
    };

    expect(expanded.crap.command[0]).toBe("recognizer-sense-crap");
    expect(expanded.crap.command[1]).toBe("run");
    expect(expanded.crap.command.at(-1)).toBe('{"coverage_limit":0.7}');
  });
});

describe("expandShortForms", () => {
  it("expands an empty mapping", () => {
    expect(new SensorShortForms({ crap: {} }).expanded()).toEqual({
      crap: { command: command("{}") },
    });
  });

  it("carries the settings as JSON", () => {
    expect(
      new SensorShortForms({ crap: { threshold: 0.9 } }).expanded(),
    ).toEqual({
      crap: { command: command('{"threshold":0.9}') },
    });
  });

  it("leaves an entry with a command untouched", () => {
    const entries = { crap: { command: ["mine"] } };

    expect(new SensorShortForms(entries).expanded()).toEqual(entries);
  });

  it("expands every settings mapping, structure's included, and leaves off", () => {
    const rename = (name: string) => (word: string) =>
      word === "recognizer-sense-crap" ? `recognizer-sense-${name}` : word;

    expect(
      new SensorShortForms({
        structure: { duplication: false },
        crap: {},
      }).expanded(),
    ).toEqual({
      structure: {
        command: command('{"duplication":false}').map(rename("structure")),
      },
      crap: { command: command("{}") },
    });
    expect(new SensorShortForms({ structure: "off" }).expanded()).toEqual({
      structure: "off",
    });
  });

  it("needs no second argument", () => {
    expect(new SensorShortForms({ tally: {} }).expanded()).toBeDefined();
  });

  it("passes undefined through", () => {
    expect(new SensorShortForms(undefined).expanded()).toBeUndefined();
  });

  it("expands a mapping with no manifest without one", () => {
    const expanded = new SensorShortForms({
      mine: { max_minutes: 10 },
    }).expanded() as {
      mine: Record<string, unknown>;
    };

    expect(Object.keys(expanded.mine)).toEqual(["command"]);
  });
});

describe("the thresholds config examples", () => {
  it("expands the short form exactly", () => {
    const config = parseConfig(
      "sensors:\n  crap:\n    threshold: 15\n    coverage_limit: false\n",
    );

    expect(config.sensors()?.crap).toEqual({
      command: command('{"threshold":15,"coverage_limit":false}'),
    });
  });

  it("rejects both lines on one metric", () => {
    expect(() =>
      parseConfig("sensors:\n  crap:\n    coverage_limit: 2\n"),
    ).toThrow(/config\/sensors\/crap/);
  });
});

describe("the registry", () => {
  const withManifest = (name: string) => ({
    name,
    command: [`recognizer-sense-${name}`, "run"],
    manifest: [`recognizer-sense-${name}`, "manifest"],
  });
  const installed = readRegisteredExamples([
    withManifest("crap"),
    withManifest("mutation"),
  ]);

  it("lists crap and mutation and hides the configuration-only sensors", () => {
    expect(
      installed.sensors.filter(({ listed }) => listed).map(({ name }) => name),
    ).toEqual(["crap", "mutation"]);
    expect(
      installed.sensors.filter(({ listed }) => !listed).map(({ name }) => name),
    ).toEqual([]);
  });

  it("marks only crap and mutation as running tests", () => {
    expect(
      installed.sensors
        .filter(({ runs_tests }) => runs_tests)
        .map(({ name }) => name),
    ).toEqual(["crap", "mutation"]);
  });

  it("marks only mutation as taking a module scope, read from the manifests", () => {
    expect(isScoped(["recognizer-sense-mutation", "run"], installed)).toBe(
      true,
    );

    for (const name of ["crap"]) {
      expect(isScoped([`recognizer-sense-${name}`, "run"], installed)).toBe(
        false,
      );
    }

    expect(isScoped(["my-mutation", "mutation"], installed)).toBe(false);
  });

  it("tests the run command, not the name alone, for runs_tests", () => {
    expect(runsTests(["recognizer-sense-crap", "run"], installed)).toBe(true);
    expect(runsTests(["recognizer-sense-mutation", "run"], installed)).toBe(
      true,
    );
    expect(runsTests(["my-crap", "crap"], installed)).toBe(false);
  });

  it("answers true for a custom command with a registered entry and false without one", () => {
    const custom = ["python3", "sense.py", "run", "--settings", "{}"];
    const registered = readRegisteredExamples([
      {
        name: "crap",
        command: custom,
        manifest: ["recognizer-sense-crap", "manifest"],
      },
    ]);

    expect(runsTests(custom, registered)).toBe(true);
    expect(runsTests(custom, readRegisteredExamples([]))).toBe(false);
    expect(isScoped(custom, readRegisteredExamples([]))).toBe(false);
  });

  it("adds the suites to the settings of a custom command whose entry runs tests", () => {
    const custom = ["python3", "sense.py", "run", "--settings", "{}"];
    const registered = readRegisteredExamples([
      {
        name: "crap",
        command: custom,
        manifest: ["recognizer-sense-crap", "manifest"],
      },
    ]);
    const suites = [{ name: "api" }];

    expect(withSuiteSettings(custom, registered, suites).at(-1)).toBe(
      JSON.stringify({ tests: suites }),
    );
    expect(withSuiteSettings(custom, readRegisteredExamples([]), suites)).toBe(
      custom,
    );
  });

  it("answers false for every sensor when no manifest was read", () => {
    const none = readRegisteredExamples(
      [withManifest("crap"), withManifest("mutation")],
      ["crap", "mutation"],
    );

    expect(runsTests(["recognizer-sense-crap", "run"], none)).toBe(false);
    expect(receivesSuites("crap", none)).toBe(false);
  });
});

describe("the sensor config examples", () => {
  const example = (path: string) =>
    readFileSync(join(REPO, "schema/config-examples", path), "utf8");

  it("retires the overlays key with a committed old registration", () => {
    expect(() => parseConfig(example("invalid/overlays-retired.yaml"))).toThrow(
      /config\/overlays is retired.*measurers are gone/,
    );
  });

  it("accepts carry and max_minutes under sensors.mutation", () => {
    const config = parseConfig(example("valid/sensors-mutation-carry.yaml"));
    const entry = config.sensors()?.mutation as { command: string[] };
    const command = entry.command;

    expect(command[0]).toBe("recognizer-sense-mutation");
    expect(command[1]).toBe("run");
    expect(JSON.parse(command.at(-1) ?? "")).toEqual({
      carry: ["frontend/node_modules"],
      max_minutes: 5,
    });
  });

  it.each([
    "invalid/sensors-mutation-test-command.yaml",
    "invalid/sensors-mutation-coverage.yaml",
  ])("refuses the retired mutation setting in %s", (path) => {
    expect(() => parseConfig(example(path))).toThrow(
      /config\/sensors\/mutation/,
    );
  });

  it("reads a command entry and the short forms without a manifest", () => {
    const command = parseConfig(example("valid/sensors-command.yaml"));
    const short = parseConfig(example("valid/sensors-short.yaml"));

    expect(registrationsOf(command).map((one) => one.command[0])).toEqual([
      "python3",
    ]);
    expect(registrationsOf(short).map((one) => one.name)).toEqual([
      "crap",
      "mutation",
    ]);
  });

  it("refuses a manifest beside a command, naming the retired key", () => {
    expect(() =>
      parseConfig(example("invalid/sensors-manifest-retired.yaml")),
    ).toThrow(/config\/sensors\/mine\/manifest is retired/);
  });

  it("accepts the new mutation and crap keys", () => {
    expect(() =>
      parseConfig(example("valid/sensors-mutation-short.yaml")),
    ).not.toThrow();
    expect(() =>
      parseConfig(example("valid/sensors-crap-short.yaml")),
    ).not.toThrow();
  });

  it("rejects the retired crap overlay setting under sensors.mutation", () => {
    const retired = ["crap", "overlay"].join("_");

    expect(() =>
      parseConfig(`sensors:\n  mutation:\n    ${retired}: x.json\n`),
    ).toThrow(/config\/sensors\/mutation/);
  });

  it("gives crap no default coverage", () => {
    const config = parseConfig("sensors:\n  crap: {}\n");
    const entry = config.sensors()?.crap as { command: string[] };
    const command = entry.command;

    expect(command.at(-1)).toBe("{}");
  });

  it("retires the old mutate form with the same message", () => {
    expect(() =>
      parseConfig("overlays:\n  mutate:\n    test_command: [npm, test]\n"),
    ).toThrow(/config\/overlays is retired.*measurers are gone/);
  });

  it("retires an overlays key that holds a mutate command", () => {
    expect(() =>
      parseConfig(
        "overlays:\n  mutate:\n    command: [run]\n    metrics:\n      - {name: m, type: count, granularity: member, bad: high}\n",
      ),
    ).toThrow(/config\/overlays is retired.*measurers are gone/);
  });

  it("still parses a config without overlays", () => {
    expect(parseConfig("sensors:\n  crap: {}\n").sensors()).toBeDefined();
  });
});

describe("scan schema version", () => {
  it("reads scan schema version 7", () => {
    expect(SCAN_SCHEMA_VERSION).toBe(7);
  });
});

describe("the tests list", () => {
  const example = (path: string) =>
    readFileSync(join(REPO, "schema/config-examples", path), "utf8");
  const settingsOf = (entry: unknown): Record<string, unknown> => {
    const command = (entry as { command: string[] }).command;

    return JSON.parse(command.at(-1) ?? "{}");
  };

  it.each([
    "valid/tests-python-activate.yaml",
    "valid/tests-typescript-vitest.yaml",
    "valid/tests-typescript-jest.yaml",
    "valid/tests-five-languages.yaml",
  ])("accepts %s", (path) => {
    expect(parseConfig(example(path)).suites()?.length).toBeGreaterThan(0);
  });

  it.each([
    "invalid/tests-empty.yaml",
    "invalid/tests-absolute-directory.yaml",
    "invalid/sensors-crap-test-command.yaml",
  ])("rejects %s", (path) => {
    expect(() => parseConfig(example(path))).toThrow(InputError);
  });

  it.each([
    "unpublished/tests-unknown-language.yaml",
    "unpublished/tests-bad-coverage-format.yaml",
    "unpublished/tests-missing-coverage.yaml",
    "unpublished/tests-unknown-key.yaml",
  ])(
    "reads %s, leaving the published values to survey and the doctor",
    (path) => {
      expect(parseConfig(example(path)).suites()?.length).toBeGreaterThan(0);
    },
  );

  it("accepts any non-empty language, runner and coverage format", () => {
    const text = `tests:\n  - name: odd\n    language: zig\n    directory: .\n    command: x\n    runner: mocha\n    coverage:\n      path: c\n      format: tap\n`;

    expect(parseConfig(text).suites()?.[0]).toMatchObject({
      language: "zig",
      runner: "mocha",
      coverage: { format: "tap" },
    });
  });

  it.each([
    [
      "language",
      'tests:\n  - name: a\n    language: ""\n    directory: .\n    command: x\n    coverage:\n      path: c\n      format: lcov\n',
    ],
    [
      "runner",
      'tests:\n  - name: a\n    language: python\n    directory: .\n    command: x\n    runner: ""\n    coverage:\n      path: c\n      format: lcov\n',
    ],
  ])("refuses an empty %s", (_, text) => {
    expect(() => parseConfig(text)).toThrow(InputError);
  });

  it("refuses a suite key that is not a lowercase word", () => {
    const text =
      "tests:\n  - name: a\n    language: python\n    directory: .\n    command: x\n    Bad-Key: 1\n    coverage:\n      path: c\n      format: lcov\n";

    expect(() => parseConfig(text)).toThrow(InputError);
  });

  it("rejects a duplicate suite name, naming it", () => {
    const text = `${example("valid/tests-python-activate.yaml")}${example("valid/tests-python-activate.yaml").split("\n").slice(1).join("\n")}`;

    expect(() => parseConfig(text)).toThrow(
      /test suite name api is used twice/,
    );
  });

  it("hands the list to the crap and mutation short forms and to no other sensor", () => {
    const config = parseConfig(
      `${example("valid/tests-python-activate.yaml")}sensors:\n  crap: {}\n  mutation: {}\n`,
    );
    const mine = {
      name: "mine",
      command: ["mine", "run"],
      manifest: ["mine", "manifest"],
    };
    const selected = selectedWithExamples(
      [...registrationsOf(config), mine],
      config.suites(),
    );

    expect(settingsOf(selected[0]).tests).toEqual(config.suites());
    expect(settingsOf(selected[1]).tests).toEqual(config.suites());
    expect((selected[2] as { command: string[] }).command).toEqual([
      "mine",
      "run",
    ]);
  });

  it("hands no list to a mutation short form when the config has none", () => {
    const config = parseConfig("sensors:\n  mutation: {}\n");
    const selected = selectedWithExamples(
      registrationsOf(config),
      config.suites(),
    );

    expect(settingsOf(selected[0])).toEqual({});
  });
});

describe("parseConfig short form for any sensor name", () => {
  const words = (name: string, settings: string) =>
    command(settings).map((word) =>
      word === "recognizer-sense-crap" ? `recognizer-sense-${name}` : word,
    );

  it("expands tally: {} and a mapping to the command with the settings JSON", () => {
    const config = parseConfig(
      "sensors:\n  tally: {}\n  margin:\n    threshold: 3\n",
    );

    expect(config.sensors()?.tally).toEqual({ command: words("tally", "{}") });
    expect(config.sensors()?.margin).toEqual({
      command: words("margin", '{"threshold":3}'),
    });
  });

  it("leaves a command-form entry as written", () => {
    const config = parseConfig(
      "sensors:\n  tally:\n    command: [mine, run]\n",
    );

    expect(config.sensors()?.tally).toEqual({ command: ["mine", "run"] });
  });

  it("refuses a command-less unused-exports naming its config path", () => {
    expect(() => parseConfig("sensors:\n  unused-exports: {}\n")).toThrow(
      /config\/sensors\/unused-exports/,
    );
  });
});
