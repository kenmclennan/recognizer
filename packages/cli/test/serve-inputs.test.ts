import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Baseline } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import { readInputs } from "../src/serve/inputs-ops.js";
import {
  registerWords,
  registryFolderFor,
  registryIo,
} from "./plugin-registry-shim.js";

const OWN_CONFIG = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  ".recognizer",
  "config.yaml",
);

function repositoryWith(config: string | null): string {
  const root = makeTempDir("recognizer-serve-inputs-");

  mkdirSync(join(root, ".recognizer"), { recursive: true });

  if (config !== null) {
    writeFileSync(join(root, ".recognizer", "config.yaml"), config);
  }

  return root;
}

function registry(withDescriber: boolean) {
  const directory = makeTempDir("recognizer-serve-inputs-registry-");

  if (withDescriber) {
    registerWords(directory, "describer", "claude", ["/bin/true"]);
  }

  return registryIo(registryFolderFor(directory));
}

const sha256 = (text: string | Buffer) =>
  createHash("sha256").update(text).digest("hex");

describe("the inputs reply publishes the config hash", () => {
  it("is the SHA-256 of the config text read in the same call", () => {
    const text = "sensors:\n  crap: {}\n";
    const answer = readInputs(registry(false), repositoryWith(text));

    expect(answer.configText).toBe(text);
    expect(answer.configHash).toBe(sha256(text));
  });

  it("is the digest of the empty text for an absent config", () => {
    const answer = readInputs(registry(false), repositoryWith(null));

    expect(answer.configHash).toBe(sha256(""));
  });

  it("is the digest of this repository's own committed config", () => {
    const root = repositoryWith(null);

    copyFileSync(OWN_CONFIG, join(root, ".recognizer", "config.yaml"));

    const answer = readInputs(registry(false), root);

    expect(answer.configHash).toMatch(/^[0-9a-f]{64}$/);
    expect(answer.configHash).toBe(sha256(readFileSync(OWN_CONFIG)));
  });
});

describe("the inputs reply reports the describer from the registry", () => {
  it("reports describerRegistered from the registry", () => {
    const root = repositoryWith("sensors:\n  crap: {}\n");

    expect(readInputs(registry(true), root).describerRegistered).toBe(true);

    const withCommand = repositoryWith(
      "describer:\n  command: [recognizer-describe-claude, run]\n  version: v1\n",
    );

    expect(readInputs(registry(false), withCommand).describerRegistered).toBe(
      false,
    );
  });

  it("an unreadable registry folder is refused with the filesystem message", () => {
    const io = registry(true);
    const failing = {
      ...io,
      readDir: (path: string) => {
        if (path.includes("recognizer-shim-registry-")) {
          throw new Error("boom: permission denied");
        }

        return io.readDir(path);
      },
    };
    const answer = readInputs(failing, repositoryWith(null));

    expect(answer.refused).toEqual([
      "plugin registrations: boom: permission denied",
    ]);
    expect(answer.registeredSensors).toEqual([]);
    expect(answer.describerRegistered).toBe(false);
  });

  it("reads this repository's own config and the registry independently", () => {
    const root = repositoryWith(null);

    copyFileSync(OWN_CONFIG, join(root, ".recognizer", "config.yaml"));

    const none = readInputs(registry(false), root);

    expect(none.config).not.toBeNull();
    expect(none.configProblem).toBeNull();
    expect(none.describerRegistered).toBe(false);

    const some = readInputs(registry(true), root);

    expect(some.config).not.toBeNull();
    expect(some.configProblem).toBeNull();
    expect(some.describerRegistered).toBe(true);
  });
});

describe("the inputs reply names its input files", () => {
  it("carries the service's display names for the config and the policy", () => {
    const answer = readInputs(registry(false), repositoryWith(null));

    expect(answer.configDisplayName).toBe(".recognizer/config.yaml");
    expect(answer.policyDisplayName).toBe(".recognizer/policy.yaml");
  });
});

function withBaseline(text: string | null): string {
  const root = repositoryWith(null);

  if (text !== null) {
    mkdirSync(join(root, ".recognizer", "baselines"), { recursive: true });
    writeFileSync(
      join(root, ".recognizer", "baselines", "violations.json"),
      text,
    );
  }

  return root;
}

describe("the inputs reply reads the baseline through the repository", () => {
  it("a missing baseline file gives no baseline, no problem and nothing refused", () => {
    const answer = readInputs(registry(false), withBaseline(null));

    expect(answer.baseline).toBeNull();
    expect(answer.baselineProblem).toBeNull();
    expect(answer.refused).toEqual([]);
  });

  it("a valid baseline gives the identity keys of both entry shapes in order", () => {
    const text = JSON.stringify({
      schema_version: 1,
      violations: [{ from: "a.py", to: "b.py", kind: "depends" }, { id: "x" }],
    });
    const answer = readInputs(registry(false), withBaseline(text));

    expect(answer.baselineProblem).toBeNull();
    expect(answer.baseline).toHaveLength(2);
    expect(answer.baseline).toEqual([
      Baseline.keyOf({ from: "a.py", to: "b.py", kind: "depends" }),
      Baseline.keyOf({ id: "x" }),
    ]);
  });

  it("an unreadable baseline file is refused with the filesystem message", () => {
    const root = withBaseline("{}");
    const io = registry(false);
    const failing = {
      ...io,
      readFile: (path: string) => {
        if (path.endsWith("violations.json")) {
          throw new Error("boom: permission denied");
        }

        return io.readFile(path);
      },
    };
    const answer = readInputs(failing, root);

    expect(answer.refused).toEqual([
      ".recognizer/baselines/violations.json: boom: permission denied",
    ]);
    expect(answer.baseline).toBeNull();
    expect(answer.baselineProblem).toBeNull();
  });

  it("the committed check baseline reads with no problem", () => {
    const text = readFileSync(
      new URL(
        "../../../fixtures/check/.recognizer/baselines/violations.json",
        import.meta.url,
      ),
      "utf8",
    );
    const answer = readInputs(registry(false), withBaseline(text));

    expect(answer.baselineProblem).toBeNull();
    expect(answer.baseline?.length).toBe(
      (JSON.parse(text) as { violations: unknown[] }).violations.length,
    );
    expect(answer.baseline?.length).toBeGreaterThan(0);
  });
});

describe("the inputs reply reads config and policy through their repositories", () => {
  it("an unreadable config or policy file is refused with its label and the rest still reads", () => {
    const root = withBaseline(
      readFileSync(
        new URL(
          "../../../fixtures/check/.recognizer/baselines/violations.json",
          import.meta.url,
        ),
        "utf8",
      ),
    );

    writeFileSync(
      join(root, ".recognizer", "config.yaml"),
      "sensors:\n  crap: {}\n",
    );
    writeFileSync(join(root, ".recognizer", "policy.yaml"), "forbid: []\n");

    const io = registry(false);
    const failing = {
      ...io,
      readFile: (path: string) => {
        if (path.endsWith("config.yaml") || path.endsWith("policy.yaml")) {
          throw new Error("boom: permission denied");
        }

        return io.readFile(path);
      },
    };
    const answer = readInputs(failing, root);

    expect(answer.refused).toEqual([
      ".recognizer/config.yaml: boom: permission denied",
      ".recognizer/policy.yaml: boom: permission denied",
    ]);
    expect(answer.configText).toBeNull();
    expect(answer.configHash).toBe("");
    expect(answer.policy).toBeNull();
    expect(answer.baseline?.length).toBeGreaterThan(0);
  });

  it("a missing config and policy give no text, no problem and nothing refused", () => {
    const answer = readInputs(registry(false), repositoryWith(null));

    expect(answer.configText).toBeNull();
    expect(answer.config).toBeNull();
    expect(answer.policy).toBeNull();
    expect(answer.configProblem).toBeNull();
    expect(answer.policyProblem).toBeNull();
    expect(answer.refused).toEqual([]);
  });
});
