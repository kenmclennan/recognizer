import { describe, expect, it } from "vitest";

import { retiredKeyFor, retiredKeysIn } from "../../src/index.js";

const paths = (document: unknown): string[] =>
  retiredKeysIn(document).map(({ path }) => path.join("."));

describe("the retired plugin keys", () => {
  it("reports the describer section once, at the section path", () => {
    const document = {
      describer: { command: ["x"], version: "1", build: { command: ["y"] } },
    };

    expect(paths(document)).toEqual(["describer"]);
  });

  it("reports the install section once, at the section path", () => {
    expect(paths({ install: { tool: "brew install x" } })).toEqual(["install"]);
  });

  it("reports each sensor manifest with the matched name filled in", () => {
    const document = {
      sensors: {
        crap: { manifest: ["a"] },
        mutation: { manifest: ["b"] },
      },
    };

    expect(paths(document)).toEqual([
      "sensors.crap.manifest",
      "sensors.mutation.manifest",
    ]);
  });

  it("names the matched sensor in the removal command", () => {
    const [retired] = retiredKeysIn({ sensors: { mine: { manifest: ["a"] } } });

    expect(retired?.message).toContain(
      "recognizer config --unset sensors.mine.manifest",
    );
  });

  it("reports only the sensor entry that holds a manifest in a mixed document", () => {
    const document = {
      sensors: {
        crap: { manifest: ["a"], threshold: 25 },
        mutation: { max_minutes: 5 },
        structure: { duplication: false },
      },
    };

    expect(paths(document)).toEqual(["sensors.crap.manifest"]);
  });

  it("gives each report its removal command", () => {
    const messages = retiredKeysIn({
      describer: {},
      install: {},
      sensors: { crap: { manifest: [] } },
    }).map(({ message }) => message);

    expect(messages[0]).toContain("recognizer config --unset describer");
    expect(messages[0]).toContain("recognizer plugin register");
    expect(messages[1]).toContain("recognizer config --unset install");
    expect(messages[2]).toContain("--unset sensors.crap.manifest");
  });

  it("matches a wildcard step against any one segment by dotted key", () => {
    expect(retiredKeyFor("sensors.mine.manifest")?.path).toEqual([
      "sensors",
      "mine",
      "manifest",
    ]);
    expect(retiredKeyFor("sensors.mine.threshold")).toBeUndefined();
    expect(retiredKeyFor("sensors.manifest")).toBeUndefined();
  });

  it("matches a dotted key under a retired section", () => {
    expect(retiredKeyFor("describer.build.command")?.path).toEqual([
      "describer",
    ]);
    expect(retiredKeyFor("install.tool")?.path).toEqual(["install"]);
  });
});
