import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CoreSettings, type DescriberRef } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { type Io, nodeIo } from "../../src/cli.js";
import { describingFor } from "../../src/describing-container.js";
import { REPO } from "../helpers.js";

function ioFor(directory: string, home = "/home/someone"): Io {
  return {
    ...nodeIo(),
    env: (name) =>
      name === "RECOGNIZER_APP_CONFIG_DIR"
        ? directory
        : name === "HOME"
          ? home
          : undefined,
  };
}

function configIn(directory: string): string {
  return join(directory, "config.json");
}

const DESCRIBER: DescriberRef = {
  describerRef: true,
  version: "1",
  command: [
    "node",
    join(REPO, "packages/cli/test/fixtures/fake-describer.mjs"),
    "run",
    "{request}",
  ],
};

const BARE: DescriberRef = {
  describerRef: true,
  version: "1",
  command: [
    "node",
    join(REPO, "packages/cli/test/fixtures/fake-describer-no-model.mjs"),
    "run",
    "--model",
    "{model}",
    "{request}",
  ],
};

const batch = CoreSettings.machine().setting("describing.batch_size");

function read(directory: string, describer = DESCRIBER) {
  return describingFor(ioFor(directory)).describingSettings(
    describer,
    directory,
  );
}

describe("describing settings through the CLI", () => {
  it("reads the describer's published model and core's defaults from an empty folder and writes nothing", () => {
    const directory = makeTempDir("recognizer-settings-");
    const result = read(directory);

    expect(result.values.model).toBe("fake-default");
    expect(result.concurrentRuns).toBe(batch.default);
    expect(result.prices?.opus).toEqual({ input: 4, output: 20 });
    expect(existsSync(configIn(directory))).toBe(false);
    expect(existsSync(`${configIn(directory)}.tmp`)).toBe(false);
  });

  it("returns what the file holds without rewriting it", () => {
    const directory = makeTempDir("recognizer-settings-");
    const text = JSON.stringify({
      describing: { model: "opus", batch_size: 8 },
    });

    writeFileSync(configIn(directory), text);

    expect(read(directory)).toMatchObject({
      values: { model: "opus" },
      concurrentRuns: 8,
    });
    expect(readFileSync(configIn(directory), "utf8")).toBe(text);
  });

  it("keeps a stored model and reads a missing threshold as core's default", () => {
    const directory = makeTempDir("recognizer-settings-");

    writeFileSync(
      configIn(directory),
      JSON.stringify({ describing: { model: "sonnet", batch_size: 2 } }),
    );

    expect(read(directory)).toMatchObject({
      values: { model: "sonnet" },
      concurrentRuns: 2,
    });
  });

  it("returns every published setting, the manifest's and a stored extra", () => {
    const directory = makeTempDir("recognizer-settings-");

    writeFileSync(
      configIn(directory),
      JSON.stringify({ describing: { effort: "low", batch_size: 2 } }),
    );

    expect(read(directory).values).toEqual({
      model: "fake-default",
      effort: "low",
    });
  });

  it("fails naming describing.model when nothing stores a model and the describer publishes none", () => {
    const directory = makeTempDir("recognizer-settings-");

    expect(() => read(directory, BARE)).toThrow(/describing\.model/);

    writeFileSync(
      configIn(directory),
      JSON.stringify({ describing: { model: "opus" } }),
    );

    expect(read(directory, BARE).values.model).toBe("opus");
  });

  it.each([
    ["model", { model: "-x", batch_size: 4 }],
    ["model", { model: "a b", batch_size: 4 }],
    ["model", { model: "", batch_size: 4 }],
    ["model", { model: null, batch_size: 4 }],
    ["batch_size", { model: "sonnet", batch_size: 0 }],
    ["batch_size", { model: "sonnet", batch_size: 17 }],
    ["batch_size", { model: "sonnet", batch_size: 2.5 }],
    ["batch_size", { model: "sonnet", batch_size: "4" }],
    ["confirm_above_usd", { model: "a", batch_size: 4, confirm_above_usd: -1 }],
    [
      "confirm_above_usd",
      { model: "a", batch_size: 4, confirm_above_usd: "5" },
    ],
    [
      "confirm_above_usd",
      { model: "a", batch_size: 4, confirm_above_usd: null },
    ],
    [
      "confirm_above_usd",
      { model: "a", batch_size: 4, confirm_above_usd: 10001 },
    ],
  ])("rejects a bad %s", (key, describing) => {
    const directory = makeTempDir("recognizer-settings-");

    writeFileSync(configIn(directory), JSON.stringify({ describing }));

    expect(() => read(directory)).toThrow(new RegExp(`describing\\.${key}`));
  });

  it("rejects a describing that is not an object and a file that is not JSON", () => {
    const directory = makeTempDir("recognizer-settings-");

    writeFileSync(configIn(directory), JSON.stringify({ describing: 3 }));

    expect(() => read(directory)).toThrow(/describing/);

    writeFileSync(configIn(directory), "not json");

    expect(() => read(directory)).toThrow(/not valid JSON/);
  });
});
