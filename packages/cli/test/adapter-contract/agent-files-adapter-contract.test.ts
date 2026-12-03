import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { ProtectedPaths } from "@recognizer/core";
import { describe, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { ProtectedPaths as CoreProtectedPaths } from "../../../core/src/index.js";
import { FakeAgentFiles } from "../../../core/test/fakes/fake-agent-files.js";
import { AgentFilesAdapter } from "../../src/adapters/filesystem/agent-files-adapter.js";
import { nodeIo } from "../../src/cli.js";
import {
  type AgentFilesSubject,
  agentFilesCases,
  refusesWithoutHome,
} from "../agent-files-cases.js";

function realSubject(): AgentFilesSubject {
  const home = makeTempDir("recognizer-agent-files-");
  const io = {
    ...nodeIo(),
    env: (name: string) => (name === "HOME" ? home : undefined),
  };
  const files = new AgentFilesAdapter(io);
  const claude = join(home, ".claude");
  const skillFolder = (folder: string) => join(claude, "skills", folder);
  const put = (path: string, text: string) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  const read = (path: string) =>
    existsSync(path) ? readFileSync(path, "utf8") : null;

  return {
    files,
    recognizerDenyRules: () =>
      files.denyRules(ProtectedPaths.recognizer()).arranged([]).deny,
    placeSettings: (text) => put(join(claude, "settings.json"), text),
    placeSkill: (folder, text) =>
      put(join(skillFolder(folder), "SKILL.md"), text),
    placeOther: (folder) => put(join(skillFolder(folder), "other.txt"), "x"),
    settingsText: () => read(join(claude, "settings.json")),
    skillText: (folder) => read(join(skillFolder(folder), "SKILL.md")),
    folderExists: (folder) => existsSync(skillFolder(folder)),
    leftovers: () =>
      readdirSync(claude).filter((name) => name !== "settings.json"),
  };
}

agentFilesCases("AgentFiles contract (fake)", () => {
  const fake = new FakeAgentFiles();

  return {
    files: fake,
    recognizerDenyRules: () =>
      fake.denyRules(CoreProtectedPaths.recognizer()).arranged([]).deny,
    placeSettings: (text) => fake.placeSettings(text),
    placeSkill: (folder, text) => fake.placeSkill(folder, text),
    placeOther: (folder) => fake.placeOther(folder),
    settingsText: () => fake.settingsText(),
    skillText: (folder) => fake.skillText(folder),
    folderExists: (folder) => fake.folderExists(folder),
    leftovers: () => fake.leftovers(),
  };
});

agentFilesCases("AgentFiles contract (real adapter)", realSubject);

describe("AgentFiles contract (real adapter) home", () => {
  it("an_unset_or_empty_HOME_throws_invalid_request_naming_HOME", () => {
    for (const home of [undefined, ""]) {
      refusesWithoutHome(
        () =>
          new AgentFilesAdapter({
            ...nodeIo(),
            env: (name: string) => (name === "HOME" ? home : undefined),
          }),
      );
    }
  });
});
