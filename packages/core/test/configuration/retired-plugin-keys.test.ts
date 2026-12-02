import { describe, expect, it } from "vitest";

import { ConfigInspection, RetiredKeys } from "../../src/index.js";

const paths = (document: unknown): string[] =>
  ConfigInspection.of(document)
    .retiredKeys()
    .map(({ path }) => path.join("."));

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
    const [retired] = ConfigInspection.of({
      sensors: { mine: { manifest: ["a"] } },
    }).retiredKeys();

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
    const messages = ConfigInspection.of({
      describer: {},
      install: {},
      sensors: { crap: { manifest: [] } },
    })
      .retiredKeys()
      .map(({ message }) => message);

    expect(messages[0]).toContain("recognizer config --unset describer");
    expect(messages[0]).toContain("recognizer plugin register");
    expect(messages[1]).toContain("recognizer config --unset install");
    expect(messages[2]).toContain("--unset sensors.crap.manifest");
  });

  it("matches a wildcard step against any one segment by dotted key", () => {
    expect(
      RetiredKeys.standard().keyFor("sensors.mine.manifest")?.path,
    ).toEqual(["sensors", "mine", "manifest"]);
    expect(
      RetiredKeys.standard().keyFor("sensors.mine.threshold"),
    ).toBeUndefined();
    expect(RetiredKeys.standard().keyFor("sensors.manifest")).toBeUndefined();
  });

  it("matches a dotted key under a retired section", () => {
    expect(
      RetiredKeys.standard().keyFor("describer.build.command")?.path,
    ).toEqual(["describer"]);
    expect(RetiredKeys.standard().keyFor("install.tool")?.path).toEqual([
      "install",
    ]);
  });
});
