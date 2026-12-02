import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { nodeIo } from "../src/cli.js";
import { parseConfig } from "../src/config-parse.js";
import { InputError } from "../src/errors.js";
import { readResponsibilitiesOp } from "../src/serve/responsibilities-ops.js";
import { REPO } from "./helpers.js";

const EXAMPLES = join(REPO, "schema/responsibilities-examples");
const CONFIGS = join(REPO, "schema/config-examples");

const read = (dir: string, kind: string) =>
  readdirSync(join(dir, kind)).map(
    (name) => [name, readFileSync(join(dir, kind, name), "utf8")] as const,
  );

function statesFor(
  responsibilities: string | null,
  config: string | null,
  modules: string[],
) {
  const root = makeTempDir("responsibility-examples-");

  mkdirSync(join(root, ".recognizer"), { recursive: true });

  if (responsibilities !== null) {
    writeFileSync(
      join(root, ".recognizer/responsibilities.json"),
      responsibilities,
    );
  }

  if (config !== null) {
    writeFileSync(join(root, ".recognizer/config.yaml"), config);
  }

  return readResponsibilitiesOp(nodeIo({ cwd: root } as never), root, modules)
    .states;
}

function kindsFor(
  responsibilities: string | null,
  config: string | null,
  modules: string[],
) {
  const states = statesFor(responsibilities, config, modules);

  return modules.map((id) => states[id]!.kind);
}

function parseMessages(text: string): string[] {
  try {
    parseConfig(text);
  } catch (error) {
    if (error instanceof InputError) {
      return error.messages;
    }
  }

  throw new Error("the config parsed");
}

describe("the repository's own examples", () => {
  it.each(read(EXAMPLES, "valid"))("reads valid %s", (_, text) => {
    const modules = Object.keys(JSON.parse(text).modules);
    const config = readFileSync(join(CONFIGS, "valid/sensors.yaml"), "utf8");

    for (const kind of kindsFor(text, config, ["unlisted.py", ...modules])) {
      expect(["current", "out-of-date", "missing"]).toContain(kind);
    }
  });

  it.each(read(EXAMPLES, "invalid"))(
    "reports invalid %s as unknown",
    (_, text) => {
      expect(kindsFor(text, null, ["a.py"])).toEqual(["unknown"]);
    },
  );

  it.each(read(CONFIGS, "invalid"))(
    "reports invalid config %s as unknown",
    (_, text) => {
      expect(kindsFor(null, text, ["a.py"])).toEqual(["unknown"]);
    },
  );

  it("reports an invalid config's messages after config.yaml", () => {
    const text = readFileSync(join(CONFIGS, "invalid/bad-yaml.yaml"), "utf8");

    expect(statesFor(null, text, ["a.py"])["a.py"]).toEqual({
      kind: "unknown",
      reason: `config.yaml: ${parseMessages(text).join("; ")}`,
    });
  });
});

describe("a config that cannot be read", () => {
  it("reports every module as unknown", () => {
    const root = makeTempDir("responsibility-unreadable-config-");

    mkdirSync(join(root, ".recognizer"), { recursive: true });
    writeFileSync(join(root, ".recognizer/config.yaml"), "sensors: {}\n");

    const io = nodeIo({ cwd: root } as never);
    const failing = {
      ...io,
      readFile: (path: string) => {
        if (path.endsWith("config.yaml")) {
          throw new Error("boom");
        }

        return io.readFile(path);
      },
    };
    const { states } = readResponsibilitiesOp(failing, root, ["a.py"]);

    expect(states["a.py"]).toEqual({
      kind: "unknown",
      reason: "config.yaml: boom",
    });
  });
});
