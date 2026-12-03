import { describe, expect, it } from "vitest";
import { realTreeComparison, writeTree } from "./fixture-tree.js";
import { noAssistantToolNames } from "./no-assistant-tool-names.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("only an adapter names an assistant's tools", () => {
  it("reports a tool name or a tool rule outside an adapter", () => {
    const root = writeTree({
      "packages/core/src/application/configuration/ask/ask.use-case.ts": [
        'const tools = ["Read", "Glob"];',
        "const deny = `Edit(${folder}/**)`;",
        "",
      ].join("\n"),
      "packages/app/src/ask.ts": "const rule = 'Bash(recognizer uses:*)';\n",
      "packages/sensor-structure/src/ask.ts": 'const tool = "Grep";\n',
    });

    expect(noAssistantToolNames(root)).toEqual([
      "packages/app/src/ask.ts: Bash",
      "packages/core/src/application/configuration/ask/ask.use-case.ts: Edit",
      "packages/core/src/application/configuration/ask/ask.use-case.ts: Glob",
      "packages/core/src/application/configuration/ask/ask.use-case.ts: Read",
    ]);
    expect(noAssistantToolNames(root, [SENSOR_STRUCTURE])).toEqual([
      "packages/sensor-structure/src/ask.ts: Grep",
    ]);
  });

  it("reports nothing in an adapter, in a word used as a label, or in a longer string", () => {
    const root = writeTree({
      "packages/cli/src/adapters/system/ask-adapter.ts":
        'const tools = ["Read", "Glob", "Grep"];\n',
      "packages/app/src/notes-view.ts": [
        'const label = "Edit";',
        'const save = "Write";',
        'const text = "Read the code";',
        "",
      ].join("\n"),
    });

    expect(noAssistantToolNames(root)).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      realTreeComparison("no-assistant-tool-names", noAssistantToolNames),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      realTreeComparison("no-assistant-tool-names-sensor-structure", (root) =>
        noAssistantToolNames(root, [SENSOR_STRUCTURE]),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
