import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { NoEmptyAnswerOnFailedRead } from "./no-empty-answer-on-failed-read.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("no catch block answers a failed read or parse with an empty value", () => {
  it("reports nothing in the worked example, which catches nothing", () => {
    expect(
      new NoEmptyAnswerOnFailedRead(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual([]);
  });

  it("reports each catch after a read or parse that returns null, undefined, false, an empty object, list or string, by its owner", () => {
    const root = new FixtureTree({
      "packages/cli/src/adapters/filesystem/state-adapter.ts": [
        "export class StateAdapter {",
        "  load(text: string): unknown {",
        "    try {",
        "      return JSON.parse(text);",
        "    } catch {",
        "      return null;",
        "    }",
        "  }",
        "  names(io: { readDir(p: string): string[] }): string[] {",
        "    try {",
        "      return io.readDir('.');",
        "    } catch {",
        "      return [] as string[];",
        "    }",
        "  }",
        "  present(io: { statSync(p: string): unknown }): boolean {",
        "    try {",
        "      io.statSync('.');",
        "      return true;",
        "    } catch {",
        "      return false;",
        "    }",
        "  }",
        "}",
        "",
      ].join("\n"),
      "packages/app/src/settings-source.ts": [
        "export const settings = (text: string) => {",
        "  try {",
        "    return JSON.parse(text);",
        "  } catch (error) {",
        "    return {};",
        "  }",
        "};",
        "export function label(decodeLabel: (s: string) => string) {",
        "  try {",
        "    return decodeLabel('x');",
        "  } catch {",
        "    return '';",
        "  }",
        "}",
        "",
      ].join("\n"),
      "packages/core/src/domain/configuration/policy.entity.ts": [
        "export class Policy {",
        "  value(read: () => string): string | undefined {",
        "    try {",
        "      return read();",
        "    } catch {",
        "      return undefined;",
        "    }",
        "  }",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoEmptyAnswerOnFailedRead(root).violations()).toEqual([
      "packages/app/src/settings-source.ts: label",
      "packages/app/src/settings-source.ts: settings",
      "packages/cli/src/adapters/filesystem/state-adapter.ts: StateAdapter.load",
      "packages/cli/src/adapters/filesystem/state-adapter.ts: StateAdapter.names",
      "packages/cli/src/adapters/filesystem/state-adapter.ts: StateAdapter.present",
      "packages/core/src/domain/configuration/policy.entity.ts: Policy.value",
    ]);
  });

  it("reports nothing for a catch that rethrows, raises a failure, answers a value, returns nothing, or follows no read", () => {
    const root = new FixtureTree({
      "packages/cli/src/adapters/filesystem/state-adapter.ts": [
        "export class StateAdapter {",
        "  absent(read: () => string): string | null {",
        "    try {",
        "      return read();",
        "    } catch (error) {",
        "      if ((error as { code?: string }).code === 'ENOENT') {",
        "        return null;",
        "      }",
        "      throw error;",
        "    }",
        "  }",
        "  broken(text: string): unknown {",
        "    try {",
        "      return JSON.parse(text);",
        "    } catch {",
        "      throw new Error('not valid JSON');",
        "    }",
        "  }",
        "  failure(text: string): unknown {",
        "    try {",
        "      return JSON.parse(text);",
        "    } catch (error) {",
        "      return { failed: String(error) };",
        "    }",
        "  }",
        "  quiet(text: string): void {",
        "    try {",
        "      JSON.parse(text);",
        "    } catch {",
        "      return;",
        "    }",
        "  }",
        "  write(save: () => void): boolean {",
        "    try {",
        "      save();",
        "      return true;",
        "    } catch {",
        "      return false;",
        "    }",
        "  }",
        "  later(text: string): () => unknown {",
        "    try {",
        "      return () => JSON.parse(text);",
        "    } catch {",
        "      return () => null;",
        "    }",
        "  }",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoEmptyAnswerOnFailedRead(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-empty-answer-on-failed-read", (root) =>
        new NoEmptyAnswerOnFailedRead(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison(
        "no-empty-answer-on-failed-read-sensor-structure",
        (root) =>
          new NoEmptyAnswerOnFailedRead(root, [SENSOR_STRUCTURE]).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
