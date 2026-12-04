import { describe, expect, it } from "vitest";
import {
  CoreKeys,
  type KeyEntry,
  KeySchemas,
  type PaneDescriber,
  type PaneSensor,
  type Setting,
  SettingsPanes,
} from "../../src/index.js";
import { STRUCTURE_KEYS, STRUCTURE_SENSOR } from "./structure-manifest.js";

const SUITE_KEYS: KeyEntry[] = [
  {
    key: "tests.<name>.directory",
    type: "path",
    description: "the folder",
    example: "tests.unit.directory .",
  },
];

const sensorKeys = (...keys: string[]) => ({
  keys_version: 1 as const,
  owner: "sensors",
  placeholders: {
    name: "^[a-z0-9]+$",
    language: "^[a-z]+$",
  },
  sections: [],
  keys: [
    ...keys.map(
      (key): KeyEntry => ({
        key,
        type: "number",
        description: key,
        example: `${key} 1`,
      }),
    ),
    ...SUITE_KEYS,
  ],
});

const published = (...keys: string[]) =>
  KeySchemas.of([new CoreKeys().schema(), sensorKeys(...keys)]).publish(
    "config",
  );

const setting = (key: string, over: Partial<Setting> = {}): Setting => ({
  key,
  type: "number",
  description: key,
  example: `${key} 1`,
  ...over,
});

const sensor = (
  name: string,
  display: string,
  settings: Setting[],
  over: Partial<PaneSensor> = {},
): PaneSensor => ({
  name,
  display,
  runs_tests: false,
  settings,
  ...over,
});

const describer = (settings: Setting[] = []): PaneDescriber => ({
  name: "claude",
  display: "Claude",
  settings,
});

const names = (panes: ReturnType<SettingsPanes["panes"]>, group?: string) =>
  panes
    .filter((pane) => group === undefined || pane.group === group)
    .map((pane) => pane.name);

const fieldsOf = (
  pane: ReturnType<SettingsPanes["panes"]>[number] | undefined,
) => (pane?.sections ?? []).flatMap((section) => section.settings);

describe("settingsPanes", () => {
  const zed = sensor("zed", "Zed", [
    setting("limit", { label: "Zed limit", order: 2 }),
    setting("first", { label: "Zed first", order: 1 }),
    setting("unordered", { label: "Zed unordered" }),
  ]);
  const alpha = sensor("alpha", "alpha", [setting("a", { label: "Alpha a" })]);
  const keys = published(
    "sensors.zed.limit",
    "sensors.zed.first",
    "sensors.zed.unordered",
    "sensors.alpha.a",
  );

  it("comes out core machine panes, plugin machine panes, core repository panes, plugin repository panes by display", () => {
    const panes = SettingsPanes.of({
      sensors: [zed, alpha],
      describers: [describer()],
      published: keys,
    }).panes();

    expect(names(panes)).toEqual([
      "Editor",
      "Describing",
      "Setup",
      "alpha",
      "Zed",
    ]);
    expect(names(panes, "machine")).toEqual(["Editor", "Describing", "Setup"]);
    expect(panes.filter((pane) => pane.core).map((pane) => pane.id)).toEqual([
      "editor",
      "describing",
      "setup",
    ]);
  });

  it("orders the fields by order and then by manifest position", () => {
    const panes = SettingsPanes.of({
      sensors: [zed],
      describers: [],
      published: keys,
    }).panes();

    expect(
      fieldsOf(panes.find((pane) => pane.id === "zed")).map(
        (field) => field.label,
      ),
    ).toEqual(["Zed first", "Zed limit", "Zed unordered"]);
  });

  it("places sections in the order of their first field, the unlabelled ones first", () => {
    const sectioned = sensor("zed", "Zed", [
      setting("b", { label: "B", section: "Second", order: 1 }),
      setting("a", { label: "A", section: "First", order: 2 }),
      setting("c", { label: "C", section: "Second", order: 3 }),
      setting("d", { label: "D", order: 4 }),
    ]);
    const panes = SettingsPanes.of({
      sensors: [sectioned],
      describers: [],
      published: published(
        "sensors.zed.a",
        "sensors.zed.b",
        "sensors.zed.c",
        "sensors.zed.d",
      ),
    }).panes();
    const pane = panes.find((one) => one.id === "zed");

    expect(pane?.sections.map((section) => section.title)).toEqual([
      null,
      "Second",
      "First",
    ]);
    expect(pane?.sections[1]?.settings.map((one) => one.label)).toEqual([
      "B",
      "C",
    ]);
  });

  it("yields no pane for a plugin whose settings have no label", () => {
    const bare = sensor("zed", "Zed", [setting("limit")]);
    const panes = SettingsPanes.of({
      sensors: [bare, alpha],
      describers: [],
      published: keys,
    }).panes();

    expect(names(panes, "repository")).toEqual(["alpha"]);
  });

  it("drops a setting whose key is not published and keeps the pane for the known one", () => {
    const mixed = sensor("zed", "Zed", [
      setting("limit", { label: "Known" }),
      setting("missing", { label: "Unknown" }),
    ]);
    const panes = SettingsPanes.of({
      sensors: [mixed],
      describers: [],
      published: published("sensors.zed.limit"),
    }).panes();
    const pane = panes.find((one) => one.id === "zed");

    expect(fieldsOf(pane).map((field) => field.label)).toEqual(["Known"]);
    expect(fieldsOf(pane).map((field) => field.key)).toEqual([
      "sensors.zed.limit",
    ]);
  });

  it("expands a setting with labels to one field per value with its unit and default", () => {
    const labelled = sensor("zed", "Zed", [
      setting("cap.<language>", {
        labels: { python: "Python cap", rust: "Rust cap" },
        units: { python: "lines", rust: "nodes" },
        defaults: { python: 10, rust: 20 },
      }),
    ]);
    const panes = SettingsPanes.of({
      sensors: [labelled],
      describers: [],
      published: published("sensors.zed.cap.<language>"),
    }).panes();
    const fields = fieldsOf(panes.find((one) => one.id === "zed"));

    expect(
      fields.map((field) => [
        field.key,
        field.label,
        field.unit,
        field.default,
      ]),
    ).toEqual([
      ["sensors.zed.cap.python", "Python cap", "lines", 10],
      ["sensors.zed.cap.rust", "Rust cap", "nodes", 20],
    ]);
  });

  it("puts a describer's machine model into the describing pane by its order", () => {
    const model = setting("model", {
      type: "string",
      scope: "machine",
      label: "Model",
      default: "haiku",
      order: 1,
    });
    const first = SettingsPanes.of({
      sensors: [],
      describers: [describer([model])],
      published: keys,
    })
      .panes()
      .find((pane) => pane.id === "describing");

    expect(fieldsOf(first).map((field) => field.key)).toEqual([
      "describing.model",
      "describing.batch_size",
      "describing.confirm_above_usd",
    ]);

    const last = SettingsPanes.of({
      sensors: [],
      describers: [describer([{ ...model, order: 9 }])],
      published: keys,
    })
      .panes()
      .find((pane) => pane.id === "describing");

    expect(fieldsOf(last).map((field) => field.key)).toEqual([
      "describing.batch_size",
      "describing.confirm_above_usd",
      "describing.model",
    ]);
  });

  it("shows the suites only when a sensor runs tests and the suite keys are published", () => {
    const runner = sensor("zed", "Zed", [setting("limit", { label: "Zed" })], {
      runs_tests: true,
      suite_keys: {
        section: {},
        keys: [setting("tests.<name>.directory", { label: "Directory" })],
      },
    });
    const withSuites = SettingsPanes.of({
      sensors: [runner],
      describers: [],
      published: published("sensors.zed.limit"),
    }).panes();
    const without = SettingsPanes.of({
      sensors: [zed],
      describers: [],
      published: keys,
    }).panes();

    expect(names(withSuites, "repository")).toEqual(["Zed", "Test suites"]);
    expect(
      withSuites.find((pane) => pane.id === "suites")?.suites?.keys[0]?.label,
    ).toBe("Directory");
    expect(names(without)).not.toContain("Test suites");
  });

  it("passes a suite key's choices_by through unchanged", () => {
    const choicesBy = {
      key: "tests.<name>.language",
      choices: { a: [], b: ["x"] },
    };
    const runner = sensor("zed", "Zed", [setting("limit", { label: "Zed" })], {
      runs_tests: true,
      suite_keys: {
        section: {},
        keys: [
          setting("tests.<name>.runner", {
            label: "Runner",
            choices_by: choicesBy,
          }),
        ],
      },
    });
    const panes = SettingsPanes.of({
      sensors: [runner],
      describers: [],
      published: published("sensors.zed.limit"),
    }).panes();

    expect(
      panes.find((pane) => pane.id === "suites")?.suites?.keys[0]?.choices_by,
    ).toEqual(choicesBy);
  });

  it("shows the core panes with every plugin missing", () => {
    const panes = SettingsPanes.of({
      sensors: [],
      describers: [],
      published: KeySchemas.of([new CoreKeys().schema()]).publish("config"),
    }).panes();

    expect(names(panes)).toEqual(["Editor", "Describing", "Setup"]);
    expect(names(panes, "repository")).toEqual([]);
  });

  it("builds the Structural analysis pane from the structure manifest", () => {
    const keys = KeySchemas.of([
      new CoreKeys().schema(),
      STRUCTURE_KEYS,
    ]).publish("config");

    expect(
      SettingsPanes.of({
        sensors: [],
        describers: [],
        published: keys,
      })
        .panes()
        .some((pane) => pane.id === "structure"),
    ).toBe(false);

    const panes = SettingsPanes.of({
      sensors: [STRUCTURE_SENSOR],
      describers: [],
      published: keys,
    })
      .panes()
      .filter((pane) => pane.id === "structure");

    expect(panes).toHaveLength(1);

    const [structure] = panes;

    expect(structure?.name).toBe("Structural analysis");
    expect(structure?.core).toBe(false);
    expect(structure?.group).toBe("repository");
    expect(
      structure?.sections.map((section) => [
        section.title,
        section.settings.map((field) => [
          field.key,
          field.label,
          field.default,
          field.unit,
          field.switch,
        ]),
      ]),
    ).toEqual([
      [
        "Warnings",
        [
          [
            "sensors.structure.warnings.cycle",
            "Import cycles",
            true,
            undefined,
            undefined,
          ],
          [
            "sensors.structure.warnings.orphan",
            "Orphan files",
            true,
            undefined,
            undefined,
          ],
          [
            "sensors.structure.warnings.private_imports",
            "Private imports",
            true,
            undefined,
            undefined,
          ],
          [
            "sensors.structure.warnings.unused_exports",
            "Unused exports",
            false,
            undefined,
            undefined,
          ],
        ],
      ],
      [
        "Limits",
        [
          [
            "sensors.structure.warnings.long_function.limit",
            "Long function",
            20,
            "lines",
            { key: "sensors.structure.warnings.long_function" },
          ],
          [
            "sensors.structure.warnings.complexity.limit",
            "Complexity",
            10,
            "paths",
            { key: "sensors.structure.warnings.complexity" },
          ],
          [
            "sensors.structure.huge_function_limit",
            "Huge function",
            50,
            "lines",
            undefined,
          ],
        ],
      ],
      [
        "Duplication",
        [
          [
            "sensors.structure.duplication.threshold",
            "Similarity",
            0.82,
            "0 to 1",
            undefined,
          ],
          [
            "sensors.structure.duplication.min_lines",
            "Fewest lines compared",
            4,
            "lines",
            undefined,
          ],
          [
            "sensors.structure.duplication.pair_min_lines",
            "Shorter of a pair",
            6,
            "lines",
            undefined,
          ],
          [
            "sensors.structure.duplication.min_nodes",
            "Fewest syntax nodes",
            20,
            "nodes",
            undefined,
          ],
        ],
      ],
    ]);
  });
});
