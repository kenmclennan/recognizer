import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Config } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { run } from "../src/cli.js";
import { parseConfig } from "../src/config-parse.js";
import { REPO } from "./helpers.js";
import { fakeIo, ROOT } from "./support/scan-fake-io.js";

const CONFIG = `${ROOT}/.recognizer/config.yaml`;

async function config(files: Record<string, string>, ...args: string[]) {
  const fake = fakeIo({ files });
  const code = await run(["config", ...args, "--repository", ROOT], fake.io);

  return { code, fake, text: fake.files.get(CONFIG), err: fake.err() };
}

describe("config: scanners", () => {
  it("parses the scanners section", () => {
    expect(parseConfig("scanners:\n  csharp: csharp-alt\n")).toEqual(
      Config.of({ scanners: { csharp: "csharp-alt" } }),
    );
  });

  it.each([
    ["scanners:\n  Py: x\n", "scanners"],
    ["scanners:\n  python: Bad_Name\n", "scanners"],
    ["scanners:\n  python: 3\n", "scanners"],
    ["install:\n  foo: x\n", "install is retired"],
    ["install:\n  recognizer-sense-crap: 3\n", "install is retired"],
  ])("refuses %j", (text, section) => {
    expect(() => parseConfig(text)).toThrow(section);
  });

  it("keeps the sections only when they are read", () => {
    const text = "scanners:\n  python: x\n";

    expect(parseConfig(text, ["scanners"])).toEqual(
      Config.of({ scanners: { python: "x" } }),
    );
    expect(parseConfig(text, ["sensors"])).toEqual(Config.empty());
  });

  it("sets and unsets scanners.<language> through recognizer config", async () => {
    const set = await config({}, "scanners.python", "python-alt");

    expect(set.code).toBe(0);
    expect(set.text).toContain("python: python-alt");

    const again = await config(
      { [CONFIG]: set.text as string },
      "--get",
      "scanners.python",
    );

    expect(again.code).toBe(0);
    expect(again.fake.out()).toBe("python-alt\n");

    const unset = await config(
      { [CONFIG]: set.text as string },
      "--unset",
      "scanners.python",
    );

    expect(unset.code).toBe(0);
    expect(unset.text).not.toContain("python-alt");
  });

  it("refuses to set install.<program> through recognizer config with the retired message", async () => {
    const refused = await config(
      {},
      "install.recognizer-sense-crap",
      "get crap",
    );

    expect(refused.code).toBe(2);
    expect(refused.err).toContain("config/install is retired");
  });

  it("lists the keys", async () => {
    const listed = await config({}, "--list");

    expect(listed.code).toBe(0);
  });
});

describe("the committed config examples", () => {
  const valid = join(REPO, "schema/config-examples/valid");

  it.each(readdirSync(valid))("%s still validates", (name) => {
    expect(() =>
      parseConfig(readFileSync(join(valid, name), "utf8")),
    ).not.toThrow();
  });

  it("validates this repository's own config", () => {
    expect(() =>
      parseConfig(readFileSync(join(REPO, ".recognizer/config.yaml"), "utf8")),
    ).not.toThrow();
  });
});
