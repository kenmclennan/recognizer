import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { parseConfig } from "../src/config-parse.js";
import type { InputError } from "../src/errors.js";
import { REPO } from "./helpers.js";
import { cliScenario } from "./support/cli-scenario.js";

const CONFIG = ".recognizer/config.yaml";
const SKIP = { skipRetired: true };

const DESCRIBER = 'describer:\n  command: [x, run]\n  version: "1"\n';
const INSTALL = "install:\n  recognizer-sense-crap: brew install x\n";
const MANIFEST = "sensors:\n  crap:\n    manifest: [x, manifest]\n";
const MANIFEST_WITH_SETTING =
  "sensors:\n  crap:\n    manifest: [x, manifest]\n    threshold: 25\n";

function refusal(text: string, read: "all" | "sensors" = "all"): string {
  try {
    parseConfig(text, read === "all" ? "all" : ["sensors"]);
  } catch (error) {
    return (error as InputError).messages.join("\n");
  }

  return "";
}

async function edit(text: string, ...args: string[]) {
  const scenario = cliScenario({ files: { [CONFIG]: text } });
  const done = await scenario.run([
    "config",
    ...args,
    "--repository",
    scenario.repository,
  ]);

  return { code: done.exit, text: scenario.read(CONFIG), err: done.err };
}

describe("a config holding each retired key is refused", () => {
  it("refuses describer with its message", () => {
    expect(refusal(DESCRIBER)).toContain("config/describer is retired");
    expect(refusal(DESCRIBER)).toContain("recognizer config --unset describer");
  });

  it("refuses install with its message", () => {
    expect(refusal(INSTALL)).toContain("config/install is retired");
    expect(refusal(INSTALL)).toContain("recognizer config --unset install");
  });

  it("refuses a sensor manifest naming the sensor", () => {
    expect(refusal(MANIFEST, "sensors")).toContain(
      "recognizer config --unset sensors.crap.manifest",
    );
  });

  it("skips describer and leaves nothing behind", () => {
    expect(parse(DESCRIBER).describer).toBeDefined();
    expect(parseConfig(DESCRIBER, "all", SKIP)).toEqual(parseConfig(""));
  });

  it("skips install and leaves nothing behind", () => {
    expect(parse(INSTALL).install).toBeDefined();
    expect(parseConfig(INSTALL, "all", SKIP)).toEqual(parseConfig(""));
  });

  it("skips a sensor manifest and removes the emptied sensor entry", () => {
    expect(parse(MANIFEST).sensors.crap.manifest).toBeDefined();
    expect(parseConfig(MANIFEST, "all", SKIP)).toEqual(parseConfig(""));
  });

  it("skips a sensor manifest and keeps the sensor's other setting", () => {
    expect(parse(MANIFEST_WITH_SETTING).sensors.crap.manifest).toBeDefined();
    expect(parseConfig(MANIFEST_WITH_SETTING, "all", SKIP)).toEqual(
      parseConfig("sensors:\n  crap:\n    threshold: 25\n"),
    );
  });
});

describe("recognizer config --unset clears each retired key", () => {
  it.each([
    ["describer", DESCRIBER],
    ["install", INSTALL],
    ["sensors.crap.manifest", MANIFEST],
  ])("clears %s and the section it empties", async (key, text) => {
    const done = await edit(text, "--unset", key);

    expect(done.code).toBe(0);
    expect(done.text).not.toContain("describer");
    expect(done.text).not.toContain("install");
    expect(done.text).not.toContain("manifest");
    expect(parse(done.text as string) ?? {}).toEqual({});
  });
});

describe("this repository's own config", () => {
  const text = readFileSync(join(REPO, ".recognizer/config.yaml"), "utf8");

  it("this repository's config holds no retired key", () => {
    const config = parseConfig(text);
    const document = parse(text) as Record<string, unknown>;

    expect(config.suites()?.length).toBe((document.tests as unknown[]).length);
    expect(Object.keys(document)).toEqual(["tests"]);
  });
});
