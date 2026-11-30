import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COMMANDS } from "../src/commands.js";
import { fullHelp, shortHelp } from "../src/help.js";
import { REPO } from "./helpers.js";
import { cliRoot } from "./roots.js";
import { FakeIo } from "./support/fake-io.js";

async function call(argv: string[]) {
  const cli = cliRoot({ over: new FakeIo() });
  const code = await cli.run(argv);

  return { code, out: cli.out(), err: cli.err() };
}

describe("command table", () => {
  it.each(COMMANDS.map((command) => [command.name, command] as const))(
    "%s has a full help entry",
    (_, command) => {
      expect(command.summary).not.toBe("");
      expect(command.usage).not.toBe("");
      expect(command.output.text).not.toBe("");
      expect(command.output.json).not.toBe("");
      expect(command.exitCodes.length).toBeGreaterThan(0);
      expect(command.examples.length).toBeGreaterThan(0);

      const help = fullHelp(command);

      expect(help).toContain(command.summary);

      for (const line of [
        ...command.usage.split("\n"),
        ...command.output.text.split("\n"),
        ...command.output.json.split("\n"),
      ]) {
        expect(help).toContain(line);
      }

      for (const entry of [
        ...command.arguments.map((a) => a.description),
        ...command.options.map((o) => o.flag),
        ...command.exitCodes.map((e) => e.meaning),
        ...command.examples.map((e) => e.command),
      ]) {
        expect(help).toContain(entry);
      }
    },
  );

  it("scan help lists --suites and --confirm-above", async () => {
    const { code, out } = await call(["scan", "--help"]);

    expect(code).toBe(0);
    expect(out).toContain("--suites <file>");
    expect(out).toContain("--confirm-above <usd>");
    expect(out).toContain("--ignore-retired-config");
  });

  it("lists every command once, in table order, in the short help", async () => {
    const lines = shortHelp().split("\n");
    const listed = lines
      .filter((line) => line.startsWith("  "))
      .map((line) => line.trim().split(/\s+/)[0]);

    expect(listed).toEqual(COMMANDS.map((command) => command.name));
  });

  it("holds the commands the CLI offers", async () => {
    expect(COMMANDS.map((command) => command.name)).toEqual([
      "check",
      "scan",
      "serve",
      "open",
      "uses",
      "used-by",
      "callers",
      "path",
      "find",
      "show",
      "modules",
      "views",
      "sensors",
      "config",
      "policy",
      "doctor",
      "plugin",
      "plugins",
      "windows",
      "window",
      "describe",
      "report",
      "log",
      "agents",
      "setup",
      "help",
    ]);
  });

  it.each(
    COMMANDS.map((command) => command.name).filter((name) => name !== "agents"),
  )(
    "%s: help <name> and <name> --help print the table's entry",
    async (name) => {
      const command = COMMANDS.find((entry) => entry.name === name);
      const expected = fullHelp(command as (typeof COMMANDS)[number]);

      const printed = (out: string) =>
        name === "config" || name === "policy"
          ? out.slice(0, expected.length)
          : out;
      const help = await call(["help", name]);
      const flagged = await call([name, "--help"]);

      expect({
        code: help.code,
        out: printed(help.out),
        err: help.err,
      }).toEqual({
        code: 0,
        out: expected,
        err: "",
      });
      expect({
        code: flagged.code,
        out: printed(flagged.out),
        err: flagged.err,
      }).toEqual({ code: 0, out: expected, err: "" });
      expect(printed((await call([name, "-h"])).out)).toBe(expected);
    },
  );

  it("config help prints the table's entry followed by the published keys", async () => {
    const command = COMMANDS.find((entry) => entry.name === "config");
    const expected = fullHelp(command as (typeof COMMANDS)[number]);

    for (const argv of [
      ["help", "config"],
      ["config", "--help"],
      ["config", "-h"],
    ]) {
      const { code, out, err } = await call(argv);

      expect(code).toBe(0);
      expect(err).toBe("");
      expect(out.startsWith(expected)).toBe(true);
      expect(out.slice(expected.length)).toContain("Keys:");
    }
  });

  it("agents --help prints the table's entry", async () => {
    const command = COMMANDS.find((entry) => entry.name === "agents");
    const expected = fullHelp(command as (typeof COMMANDS)[number]);

    expect(await call(["agents", "--help"])).toEqual({
      code: 0,
      out: expected,
      err: "",
    });
  });

  it.each(COMMANDS.map((command) => command.name))(
    "%s: dispatch reaches the table's run",
    async (name) => {
      const command = COMMANDS.find((entry) => entry.name === name);
      const original = (command as (typeof COMMANDS)[number]).run;
      const seen: string[][] = [];

      (command as (typeof COMMANDS)[number]).run = (argv) => {
        seen.push(argv);

        return 7;
      };

      try {
        expect((await call([name, "x", "y"])).code).toBe(7);
        expect(seen).toEqual([["x", "y"]]);
      } finally {
        (command as (typeof COMMANDS)[number]).run = original;
      }
    },
  );

  it("prints the short help and exits 0 for --help", async () => {
    expect(await call(["--help"])).toEqual({
      code: 0,
      out: shortHelp(),
      err: "",
    });
  });

  it("prints the short help on stderr and exits 2 with no arguments", async () => {
    expect(await call([])).toEqual({ code: 2, out: "", err: shortHelp() });
  });

  it("names diagnosis in the entry shape of log --json", async () => {
    expect((await call(["help", "log"])).out).toContain(
      "reason?, diagnosis?, stderr",
    );
  });

  it("lists every command for help with no name", async () => {
    expect((await call(["help"])).out).toBe(shortHelp());
  });

  it("exits 2 for help of an unknown command", async () => {
    const result = await call(["help", "nope"]);

    expect(result.code).toBe(2);
    expect(result.err).toContain("no such command: nope");
  });

  it("exits 2 with the short help for an unknown word", async () => {
    const result = await call(["frobnicate"]);

    expect(result.code).toBe(2);
    expect(result.err).toBe(shortHelp());
  });
});

describe("the scan --modules help", () => {
  it("the scan --modules help names no sensor", async () => {
    const source = readFileSync(
      join(REPO, "packages/cli/src/commands.ts"),
      "utf8",
    );
    const help = await call(["help", "scan"]);

    expect(help.code).toBe(0);

    for (const text of [source, help.out]) {
      expect(text).not.toContain("mutation sensor");
      expect(text).not.toContain("no other sensor takes it");
    }

    expect(source).toContain("whose manifest declares it scoped");
    expect(help.out).toContain("whose manifest declares it scoped");
  });
});
