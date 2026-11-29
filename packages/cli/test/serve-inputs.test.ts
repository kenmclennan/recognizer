import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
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
