import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PluginManifests } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { FakeDocumentValidators } from "../../../core/test/fakes/fake-document-validators.js";
import { FakePluginCommands } from "../../../core/test/fakes/fake-plugin-commands.js";
import { FakePluginManifests } from "../../../core/test/fakes/fake-plugin-manifests.js";
import { FakePrograms } from "../../../core/test/fakes/fake-programs.js";
import { ProgramsAdapter } from "../../src/adapters/plugins/programs-adapter.js";
import { nodeIo } from "../../src/cli.js";
import { documentValidators } from "../../src/manifest-ports.js";
import { scannerManifestText } from "../support/manifest-text.js";

interface Subject {
  readonly manifests: PluginManifests;
  readonly scanner: string;
  readonly silent: string;
  readonly cwd: string;
}

const MANIFEST = scannerManifestText("contract");

function suite(title: string, make: () => Subject): void {
  describe(title, () => {
    it("a program asked for its manifest returns the manifest it printed", () => {
      const { manifests, scanner } = make();

      expect(manifests.readProgram([scanner])).toEqual({
        ok: true,
        manifest: JSON.parse(MANIFEST),
      });
    });

    it("a manifest command is run as given", () => {
      const { manifests, scanner } = make();

      expect(manifests.readCommand([scanner, "manifest"])).toEqual({
        ok: true,
        manifest: JSON.parse(MANIFEST),
      });
    });

    it("a program that is not there is refused as not started, naming it", () => {
      const { manifests, cwd } = make();
      const absent = join(cwd, "absent-program");

      expect(manifests.readProgram([absent])).toEqual({
        ok: false,
        reason: `${absent} could not be started`,
      });
    });

    it("a manifest command whose program is not on the path is refused as not started, naming it", () => {
      const { manifests } = make();

      expect(
        manifests.readCommand(["recognizer-absent-program", "manifest"]),
      ).toEqual({
        ok: false,
        reason: "recognizer-absent-program manifest could not be started",
      });
    });

    it("a program that prints no JSON is refused, naming the command", () => {
      const { manifests, silent } = make();

      expect(manifests.readCommand([silent, "manifest"])).toEqual({
        ok: false,
        reason: `${silent} manifest manifest did not print JSON`,
      });
    });
  });
}

suite("PluginManifests contract (fake)", () => {
  const programs = new FakePrograms();
  const cwd = "/fake/bin";

  programs.install(cwd, "scanner", (args) => ({
    stdout: args[0] === "manifest" ? MANIFEST : "",
  }));
  programs.install(cwd, "silent", () => ({ stdout: "" }));

  return {
    manifests: new FakePluginManifests(
      new FakePluginCommands(programs),
      new FakeDocumentValidators(),
    ),
    scanner: `${cwd}/scanner`,
    silent: `${cwd}/silent`,
    cwd,
  };
});

suite("PluginManifests contract (real adapter)", () => {
  const cwd = makeTempDir("plugin-manifests-");
  const scanner = join(cwd, "scanner");
  const silent = join(cwd, "silent");
  const answer = join(cwd, "manifest.json");

  writeFileSync(answer, MANIFEST);
  writeFileSync(
    scanner,
    `#!/bin/sh\n[ "$1" = manifest ] && cat '${answer}'\n`,
    { mode: 0o755 },
  );
  writeFileSync(silent, "#!/bin/sh\nexit 0\n", { mode: 0o755 });

  return {
    manifests: new ProgramsAdapter(nodeIo(), documentValidators),
    scanner,
    silent,
    cwd,
  };
});
