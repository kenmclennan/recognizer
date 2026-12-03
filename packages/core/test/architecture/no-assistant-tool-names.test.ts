import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree } from "./fixture-tree.js";
import { NoAssistantToolNames } from "./no-assistant-tool-names.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("only an adapter names an assistant's tools", () => {
  it("reports a tool name or a tool rule outside an adapter", () => {
    const root = new FixtureTree({
      "packages/core/src/application/configuration/ask/ask.use-case.ts": [
        'const tools = ["Read", "Glob"];',
        "const deny = `Edit(${folder}/**)`;",
        "",
      ].join("\n"),
      "packages/app/src/ask.ts": "const rule = 'Bash(recognizer uses:*)';\n",
      "packages/sensor-structure/src/ask.ts": 'const tool = "Grep";\n',
    }).root;

    expect(new NoAssistantToolNames(root).violations()).toEqual([
      "packages/app/src/ask.ts: Bash",
      "packages/core/src/application/configuration/ask/ask.use-case.ts: Edit",
      "packages/core/src/application/configuration/ask/ask.use-case.ts: Glob",
      "packages/core/src/application/configuration/ask/ask.use-case.ts: Read",
    ]);
    expect(
      new NoAssistantToolNames(root, [SENSOR_STRUCTURE]).violations(),
    ).toEqual(["packages/sensor-structure/src/ask.ts: Grep"]);
  });

  it("reports nothing in an adapter, in a word used as a label, or in a longer string", () => {
    const root = new FixtureTree({
      "packages/cli/src/adapters/system/ask-adapter.ts":
        'const tools = ["Read", "Glob", "Grep"];\n',
      "packages/app/src/notes-view.ts": [
        'const label = "Edit";',
        'const save = "Write";',
        'const text = "Read the code";',
        "",
      ].join("\n"),
    }).root;

    expect(new NoAssistantToolNames(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-assistant-tool-names", (root) =>
        new NoAssistantToolNames(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison(
        "no-assistant-tool-names-sensor-structure",
        (root) =>
          new NoAssistantToolNames(root, [SENSOR_STRUCTURE]).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
