import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PluginCommands } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { FakePluginCommands } from "../../../core/test/fakes/fake-plugin-commands.js";
import { FakePrograms } from "../../../core/test/fakes/fake-programs.js";
import { ProgramsAdapter } from "../../src/adapters/plugins/programs-adapter.js";
import { nodeIo } from "../../src/cli.js";
import { documentValidators } from "../../src/manifest-ports.js";

interface Subject {
  readonly commands: PluginCommands;
  readonly echo: string;
  readonly cwd: string;
}

function suite(title: string, make: () => Subject): void {
  describe(title, () => {
    it("each verb returns what the program printed and its status", () => {
      const { commands, echo, cwd } = make();

      expect(commands.manifest([echo, "manifest"])).toMatchObject({
        started: true,
        status: 0,
        stdout: "said manifest",
      });
      expect(commands.check([echo, "check"], { cwd })).toMatchObject({
        started: true,
        status: 0,
        stdout: "said check",
      });
      expect(commands.guide([echo, "guide"], cwd)).toMatchObject({
        started: true,
        status: 0,
        stdout: "said guide",
      });
      expect(commands.invoke([echo, "run"], { cwd })).toMatchObject({
        started: true,
        status: 0,
        stdout: "said run",
      });
    });

    it("a program that is not there is not started", () => {
      const { commands, cwd } = make();

      expect(
        commands.check([join(cwd, "absent-program"), "check"], { cwd }).started,
      ).toBe(false);
    });

    it("a started program resolves to what it printed", async () => {
      const { commands, echo, cwd } = make();
      const running = commands.launch([echo, "run"], { cwd });

      expect(await running.result).toMatchObject({
        started: true,
        status: 0,
        stdout: "said run",
      });
    });

    it("after returns a cancel that can be called", () => {
      const { commands } = make();
      const cancel = commands.after(60_000, () => {});

      expect(() => cancel()).not.toThrow();
    });
  });
}

suite("PluginCommands contract (fake)", () => {
  const programs = new FakePrograms();
  const cwd = "/fake/bin";

  programs.install(cwd, "echo-verb", (args) => ({
    stdout: `said ${args[0]}`,
  }));

  return {
    commands: new FakePluginCommands(programs),
    echo: `${cwd}/echo-verb`,
    cwd,
  };
});

suite("PluginCommands contract (real adapter)", () => {
  const cwd = makeTempDir("plugin-commands-");
  const echo = join(cwd, "echo-verb");

  writeFileSync(echo, "#!/bin/sh\nprintf 'said %s' \"$1\"\n", {
    mode: 0o755,
  });

  return {
    commands: new ProgramsAdapter(nodeIo(), documentValidators),
    echo,
    cwd,
  };
});
