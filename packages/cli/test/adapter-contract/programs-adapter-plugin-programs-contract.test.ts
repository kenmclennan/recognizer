import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PluginPrograms } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { FakePluginPrograms } from "../../../core/test/fakes/fake-plugin-programs.js";
import { FakePrograms } from "../../../core/test/fakes/fake-programs.js";
import { ProgramsAdapter } from "../../src/adapters/plugins/programs-adapter.js";
import { nodeIo } from "../../src/cli.js";
import { documentValidators } from "../../src/manifest-ports.js";

interface Subject {
  readonly programs: PluginPrograms;
  readonly directory: string;
}

const NAME = "recognizer-sense-demo";

function suite(title: string, make: () => Subject): void {
  describe(title, () => {
    it("locates a program on PATH by its name", () => {
      const { programs, directory } = make();

      expect(programs.locate(NAME)).toBe(join(directory, NAME));
    });

    it("locates nothing for a name that is not on PATH", () => {
      const { programs } = make();

      expect(programs.locate("recognizer-sense-absent")).toBeNull();
    });

    it("lists the programs on PATH that start with a prefix", () => {
      const { programs, directory } = make();

      expect(programs.onPath(["recognizer-sense-"])).toEqual([
        { name: NAME, directory },
      ]);
      expect(programs.onPath(["recognizer-scan-"])).toEqual([]);
    });
  });
}

suite("PluginPrograms contract (fake)", () => {
  const programs = new FakePrograms();
  const directory = "/fake/bin";

  programs.install(directory, NAME, () => ({}));

  return { programs: new FakePluginPrograms(programs), directory };
});

suite("PluginPrograms contract (real adapter)", () => {
  const directory = makeTempDir("plugin-programs-");

  writeFileSync(join(directory, NAME), "#!/bin/sh\n", { mode: 0o755 });

  const io = nodeIo();

  return {
    programs: new ProgramsAdapter(
      {
        ...io,
        env: (name) => (name === "PATH" ? directory : io.env(name)),
      },
      documentValidators,
    ),
    directory,
  };
});
