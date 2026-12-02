import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PluginCheckResult } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { run } from "../src/cli.js";
import { COMMANDS } from "../src/commands.js";
import { shortHelp } from "../src/help.js";
import { pluginGuide } from "../src/plugin-guide.js";
import { capture, REPO } from "./helpers.js";
import { documentValidators } from "./support/index.js";

const CURRENT_PROTOCOL = documentValidators.facts.protocol;

const MANIFEST = JSON.parse(
  readFileSync(join(REPO, "schema/manifest.schema.json"), "utf8"),
) as {
  properties: Record<string, unknown>;
  $defs: { setting: { properties: Record<string, unknown> } };
};

function nonEmpty<T>(values: T[]): T[] {
  expect(values.length).toBeGreaterThan(0);

  return values;
}

describe("recognizer help plugin-guide", () => {
  it("prints the guide and exits 0", () => {
    const captured = capture();

    expect(run(["help", "plugin-guide"], captured.io)).toBe(0);
    expect(captured.out()).toBe(pluginGuide());
  });

  it("lists the sentence formats and the protocol that introduced them", () => {
    const guide = pluginGuide();

    for (const format of [
      "short",
      "num",
      "whole",
      "percent",
      "span",
      "before-last",
      "count",
      "distinct",
      "max",
      "join",
      "plural",
      "minus",
    ]) {
      expect(guide).toContain(format);
    }

    expect(guide).toContain("need protocol 5");
  });

  it("names the three granularities and the protocol of folder", () => {
    const guide = pluginGuide();

    expect(guide).toContain("module, member or folder");
    expect(guide).toContain("need protocol 6");
  });

  it("defines unmeasured_parts on the settled line", () => {
    const guide = pluginGuide();

    expect(guide).toContain("unmeasured_parts?");
    expect(guide).toContain("never fails the run");
  });

  it("says adding an optional manifest key is not breaking", () => {
    const guide = pluginGuide();

    expect(guide).toContain(
      "Adding an optional key to the manifest is not a breaking change",
    );
    expect(guide).toContain("ignores it");
  });

  it("documents the optional start counts", () => {
    expect(pluginGuide()).toContain("queued");
    expect(pluginGuide()).toContain("not_measured");
  });

  it("documents choices_by, its empty list and its fallback", () => {
    const guide = pluginGuide();

    expect(guide).toContain("choices_by ({ key, choices }");
    expect(guide).toContain("an empty list means the setting takes no value");
    expect(guide).toContain(
      "a choices_by whose key is not a key of the manifest",
    );
  });

  it("the_guide_lists_every_event_kind", () => {
    const guide = pluginGuide();

    for (const text of [
      "start {total, unit",
      "progress {done, total, unit",
      "note {text}",
      "diagnosis {code, text",
      "stage {name, index, of}",
      "estimate {remaining_ms}",
      "result {findings?, overlay?}",
      "settled {modified, settings",
    ]) {
      expect(guide).toContain(text);
    }
  });

  it("is a usage error with an argument", () => {
    const captured = capture();

    expect(run(["help", "plugin-guide", "extra"], captured.io)).toBe(2);
    expect(captured.out()).toBe("");
  });

  it("is not a command, and shortHelp names it", () => {
    expect(COMMANDS.map((command) => command.name)).not.toContain(
      "plugin-guide",
    );
    expect(shortHelp()).toContain(
      "run `recognizer help plugin-guide` for the guide a plugin author follows",
    );
  });

  it("holds every manifest and setting property", () => {
    const guide = pluginGuide();
    const names = nonEmpty([
      ...Object.keys(MANIFEST.properties),
      ...Object.keys(MANIFEST.$defs.setting.properties),
    ]);

    for (const name of names) {
      expect(guide).toContain(name);
    }
  });

  it("holds the events, the verbs, the schema names and the protocol", () => {
    const guide = pluginGuide();

    for (const word of nonEmpty([
      "start",
      "progress",
      "note",
      "diagnosis",
      "manifest",
      "check",
      "run",
      "guide",
      "manifest",
      "events",
      "scan",
      "findings",
      "overlay",
    ])) {
      expect(guide).toContain(word);
    }

    expect(guide).toContain(`The current one is ${CURRENT_PROTOCOL}.`);
  });

  it("names every result a real plugin check returns", async () => {
    const captured = capture();

    await run(
      [
        "plugin",
        "check",
        join(REPO, "fixtures/plugins/conforming/recognizer-scan-conforming"),
        "--json",
      ],
      captured.io,
    );

    const report = JSON.parse(captured.out()) as {
      results: PluginCheckResult[];
    };
    const names = nonEmpty(report.results.map((entry) => entry.name));
    const guide = pluginGuide();

    expect(names).toHaveLength(15);
    expect(names).toContain("placeholders");
    expect(guide).toContain(
      "placeholders     each key placeholder is declared",
    );

    for (const name of names) {
      expect(guide).toContain(name);
    }
  });

  it("says an absent slot shows the summary", () => {
    expect(pluginGuide()).toContain("show its summary");
  });

  it("says a non-number shows the summary", () => {
    expect(pluginGuide()).toContain("not a finite number");
  });

  it("never says help plugins", () => {
    expect(pluginGuide()).not.toContain("help plugins");
  });
});
