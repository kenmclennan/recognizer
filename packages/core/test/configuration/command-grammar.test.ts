import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { SetupCommandGrammar, ShellCommand } from "../../src/index.js";

const root = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
  "..",
);

const commands = JSON.parse(
  readFileSync(join(root, "fixtures/setup/commands.json"), "utf8"),
) as {
  accepted: string[][];
  refused: { argv: string[]; reason: string }[];
};

describe("setup command grammar", () => {
  it("accepts every accepted entry and refuses every refused one with its reason", () => {
    expect(commands.accepted.length).toBeGreaterThan(0);
    expect(commands.refused.length).toBeGreaterThan(0);

    for (const argv of commands.accepted) {
      expect(
        new SetupCommandGrammar().refusalOf(argv),
        argv.join(" "),
      ).toBeNull();
    }

    for (const { argv, reason } of commands.refused) {
      expect(
        new SetupCommandGrammar().refusalOf(argv),
        argv.join(" ").slice(0, 80),
      ).toBe(reason);
    }
  });
});

describe("setup command grammar for plugin commands", () => {
  it.each([
    ["recognizer", "plugin", "register", "x"],
    ["recognizer", "plugin", "add", "x"],
  ])("refuses %s %s %s %s as not a command setup may run", (...argv) => {
    expect(new SetupCommandGrammar().refusalOf(argv)).toBe(
      "not a command setup may run",
    );
  });
});

describe("quoteCommand", () => {
  it("quotes an argument that needs it", () => {
    expect(
      ShellCommand.of(["recognizer", "config", "a b", "it's"]).quoted(),
    ).toBe("recognizer config 'a b' 'it'\\''s'");
  });
});
