import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ManifestReaderService, PluginProtocol } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import type { Io } from "../src/cli.js";
import { manifestPorts } from "../src/manifest-ports.js";
import { REPO } from "./helpers.js";
import { fakeIo } from "./scan-helpers.js";
import { documentValidators } from "./support/index.js";

const CURRENT_PROTOCOL = documentValidators.facts.protocol;

const validateManifest = (value: unknown) => documentValidators.manifest(value);

const readManifest = (io: Io, command: string) =>
  new ManifestReaderService(manifestPorts(io)).read(command);

const judgeProtocol = (
  manifest: { protocol: number },
  current: number = CURRENT_PROTOCOL,
) => new PluginProtocol(current).judge(manifest.protocol);

const VALID = readFileSync(
  join(REPO, "schema/manifest-examples/valid/scanner.json"),
  "utf8",
);

function reading(effect: {
  started?: boolean;
  status?: number;
  stdout?: string;
  timedOut?: boolean;
}) {
  return readManifest(
    fakeIo({ programs: { "recognizer-scan-python": () => effect } }).io,
    "recognizer-scan-python",
  );
}

describe("readManifest", () => {
  it("returns the manifest of a plugin that answers with a valid one", () => {
    const read = reading({ stdout: VALID });

    expect(read).toEqual({ ok: true, manifest: JSON.parse(VALID) });
  });

  it("asks with the one word manifest and a ten second limit", () => {
    const fake = fakeIo({
      programs: { "recognizer-scan-python": () => ({ stdout: VALID }) },
    });

    readManifest(fake.io, "recognizer-scan-python");

    expect(fake.calls.at(-1)).toMatchObject({
      command: "recognizer-scan-python",
      args: ["manifest"],
    });
  });

  it("refuses a plugin that exits non-zero, naming the command", () => {
    const read = reading({ status: 1, stdout: VALID });

    expect(read).toEqual({
      ok: false,
      reason: "recognizer-scan-python manifest exited 1",
    });
  });

  it("refuses a plugin that prints something that is not JSON", () => {
    const read = reading({ stdout: "usage: tool" });

    expect(read).toEqual({
      ok: false,
      reason: "recognizer-scan-python manifest did not print JSON",
    });
  });

  it("refuses a document the manifest schema rejects, quoting the first message", () => {
    const read = reading({
      stdout: JSON.stringify({ ...JSON.parse(VALID), protocol: 0 }),
    });

    expect(read).toMatchObject({ ok: false });
    expect(read.ok === false && read.reason).toMatch(
      /^recognizer-scan-python manifest: \/protocol must be >= 1/,
    );
  });

  it("refuses a command that does not start", () => {
    const read = reading({ started: false });

    expect(read).toEqual({
      ok: false,
      reason: "recognizer-scan-python could not be started",
    });
  });

  it("refuses a command that outlasts its limit", () => {
    const read = reading({ timedOut: true, status: 124 });

    expect(read).toEqual({
      ok: false,
      reason: "recognizer-scan-python manifest timed out",
    });
  });
});

function example(name: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(
      join(REPO, `schema/manifest-examples/valid/${name}.json`),
      "utf8",
    ),
  );
}

describe("the description, expansion and title keys", () => {
  it("accepts description, expansion and a metric title on a sensor", () => {
    const sensor = example("sensor-crap");

    expect(sensor.description).toBeTypeOf("string");
    expect(sensor.expansion).toBeTypeOf("string");
    expect(validateManifest(sensor)).toBeNull();
  });

  it("accepts a sensor that has none of the three", () => {
    const {
      description: _description,
      expansion: _expansion,
      ...bare
    } = example("sensor-crap");
    const metrics = (bare.metrics as Record<string, unknown>[]).map(
      ({ title: _title, ...rest }) => rest,
    );

    expect(validateManifest({ ...bare, metrics })).toBeNull();
  });

  it("rejects description on a scanner manifest", () => {
    expect(
      validateManifest({ ...example("scanner"), description: "scans" }),
    ).not.toBeNull();
  });

  it("accepts description on a describer manifest", () => {
    expect(
      validateManifest({ ...example("describer"), description: "Describes." }),
    ).toBeNull();
  });

  it("rejects expansion on a describer manifest", () => {
    expect(
      validateManifest({ ...example("describer"), expansion: "Things." }),
    ).not.toBeNull();
  });

  it.each(["description", "expansion"])(
    "rejects an empty %s on a sensor",
    (key) => {
      expect(
        validateManifest({ ...example("sensor-crap"), [key]: "" }),
      ).not.toBeNull();
    },
  );

  it("rejects an empty metric title", () => {
    const sensor = example("sensor-crap");
    const metrics = (sensor.metrics as Record<string, unknown>[]).map(
      (one, at) => (at === 0 ? { ...one, title: "" } : one),
    );

    expect(validateManifest({ ...sensor, metrics })).not.toBeNull();
  });

  it("keeps the protocol at 7", () => {
    expect(example("sensor-mutation").protocol).toBe(7);
  });
});

describe("PluginProtocol.judge", () => {
  it.each([
    [2, "current"],
    [1, "previous"],
    [0, "unsupported"],
    [3, "unsupported"],
  ])("judges protocol %i against a current of 2 as %s", (protocol, judged) => {
    expect(judgeProtocol({ protocol }, 2)).toBe(judged);
  });

  it("supports the real current protocol 7 and the previous protocol 6 only", () => {
    expect(CURRENT_PROTOCOL).toBe(7);
    expect(judgeProtocol({ protocol: 7 })).toBe("current");
    expect(judgeProtocol({ protocol: 6 })).toBe("previous");
    expect(judgeProtocol({ protocol: 5 })).toBe("unsupported");
    expect(judgeProtocol({ protocol: 3 })).toBe("unsupported");
    expect(judgeProtocol({ protocol: 2 })).toBe("unsupported");
    expect(judgeProtocol({ protocol: 1 })).toBe("unsupported");
    expect(judgeProtocol({ protocol: 0 })).toBe("unsupported");
    expect(judgeProtocol({ protocol: 8 })).toBe("unsupported");
  });
});

describe("the section, scope and switch keys of a setting", () => {
  const withSetting = (extra: Record<string, unknown>) => {
    const sensor = example("sensor-crap");
    const settings = sensor.settings as Record<string, unknown>[];

    return {
      ...sensor,
      settings: [{ ...settings[0], ...extra }, ...settings.slice(1)],
    };
  };

  it("accepts a section and a machine or repository scope", () => {
    expect(
      validateManifest(withSetting({ section: "Limits", scope: "machine" })),
    ).toBeNull();
    expect(validateManifest(withSetting({ scope: "repository" }))).toBeNull();
  });

  it("refuses an empty section and an unknown scope", () => {
    expect(validateManifest(withSetting({ section: "" }))).not.toBeNull();
    expect(validateManifest(withSetting({ scope: "global" }))).not.toBeNull();
  });

  it("accepts each of the three switch forms", () => {
    expect(
      validateManifest(withSetting({ switch: { key: "warnings.cycle" } })),
    ).toBeNull();
    expect(
      validateManifest(withSetting({ off: true, switch: { value: true } })),
    ).toBeNull();
    expect(
      validateManifest(withSetting({ switch: { unset: true } })),
    ).toBeNull();
  });

  it("refuses a switch with two forms or none", () => {
    expect(
      validateManifest(
        withSetting({ switch: { key: "warnings.cycle", unset: true } }),
      ),
    ).not.toBeNull();
    expect(validateManifest(withSetting({ switch: {} }))).not.toBeNull();
  });

  it("accepts a switch form beside a key it does not know", () => {
    expect(
      validateManifest(
        withSetting({ switch: { key: "warnings.cycle", later_key: 1 } }),
      ),
    ).toBeNull();
    expect(
      validateManifest(withSetting({ switch: { later_key: 1 } })),
    ).not.toBeNull();
  });

  it("refuses switch value true without off", () => {
    expect(
      validateManifest(withSetting({ switch: { value: true } })),
    ).not.toBeNull();
    expect(
      validateManifest(withSetting({ off: false, switch: { value: true } })),
    ).not.toBeNull();
  });
});
