import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { NoEmptyAnswerOnFailedCall } from "./no-empty-answer-on-failed-call.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("no catch block answers a failed port, use case or read call with a named, literal or no-change empty value", () => {
  it("reports nothing in the worked example, which catches nothing", () => {
    expect(
      new NoEmptyAnswerOnFailedCall(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual([]);
  });

  it("reports each catch after a method call that answers a named empty value, an empty collection or a fixed no-change value, by its owner", () => {
    const root = new FixtureTree({
      "packages/core/src/application/run/read-results/read-results.use-case.ts":
        [
          "export class ReadResultsUseCase {",
          "  constructor(private readonly ports: any) {}",
          "  scans(): unknown {",
          "    try {",
          "      return this.ports.scans.load();",
          "    } catch {",
          "      return Repository.empty;",
          "    }",
          "  }",
          "  catalog(): unknown {",
          "    try {",
          "      return this.ports.catalog.sensorsInEffect();",
          "    } catch {",
          "      return EMPTY;",
          "    }",
          "  }",
          "  answer(): unknown {",
          "    try {",
          "      return this.ports.answers.execute();",
          "    } catch {",
          "      return Answer.empty();",
          "    }",
          "  }",
          "  names(): string[] {",
          "    try {",
          "      return this.ports.catalog.names();",
          "    } catch {",
          "      return [];",
          "    }",
          "  }",
          "  accepted(): unknown {",
          "    let accepted: unknown;",
          "    try {",
          "      accepted = this.ports.baselines.acceptance();",
          "    } catch {",
          "      accepted = Baseline.accepting(new Set());",
          "    }",
          "    return accepted;",
          "  }",
          "}",
          "",
        ].join("\n"),
      "packages/cli/src/adapters/filesystem/progress-adapter.ts": [
        "export class ProgressAdapter {",
        "  constructor(private readonly io: any) {}",
        "  appended(offset: number): { lines: string[]; offset: number } {",
        "    try {",
        "      return this.io.tail(offset);",
        "    } catch {",
        "      return { lines: [], offset };",
        "    }",
        "  }",
        "  state(): unknown {",
        "    try {",
        "      return this.io.progress();",
        "    } catch {",
        "      return NO_PROGRESS;",
        "    }",
        "  }",
        "  text(path: string): string {",
        "    let text: string;",
        "    try {",
        "      text = this.io.readFile(path);",
        "    } catch {",
        '      text = "";',
        "    }",
        "    return text;",
        "  }",
        "  seen(): Map<string, number> {",
        "    try {",
        "      return this.io.seen();",
        "    } catch {",
        "      return new Map();",
        "    }",
        "  }",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoEmptyAnswerOnFailedCall(root).violations()).toEqual([
      "packages/cli/src/adapters/filesystem/progress-adapter.ts: ProgressAdapter.appended",
      "packages/cli/src/adapters/filesystem/progress-adapter.ts: ProgressAdapter.seen",
      "packages/cli/src/adapters/filesystem/progress-adapter.ts: ProgressAdapter.state",
      "packages/cli/src/adapters/filesystem/progress-adapter.ts: ProgressAdapter.text",
      "packages/core/src/application/run/read-results/read-results.use-case.ts: ReadResultsUseCase.accepted",
      "packages/core/src/application/run/read-results/read-results.use-case.ts: ReadResultsUseCase.answer",
      "packages/core/src/application/run/read-results/read-results.use-case.ts: ReadResultsUseCase.catalog",
      "packages/core/src/application/run/read-results/read-results.use-case.ts: ReadResultsUseCase.names",
      "packages/core/src/application/run/read-results/read-results.use-case.ts: ReadResultsUseCase.scans",
    ]);
  });

  it("reports nothing for a catch that rethrows, passes the error on, answers a typed failure, returns nothing, or follows only a local call", () => {
    const root = new FixtureTree({
      "packages/cli/src/adapters/filesystem/state-adapter.ts": [
        "export class StateAdapter {",
        "  constructor(private readonly io: any, private readonly errors: string[]) {}",
        "  absent(path: string): string[] {",
        "    try {",
        "      return this.io.readDir(path);",
        "    } catch (error) {",
        "      if ((error as { code?: string }).code === 'ENOENT') {",
        "        return [];",
        "      }",
        "      throw error;",
        "    }",
        "  }",
        "  reported(path: string): string[] | null {",
        "    try {",
        "      return this.io.readDir(path);",
        "    } catch (error) {",
        "      this.errors.push(String(error));",
        "      return null;",
        "    }",
        "  }",
        "  parsed(text: string): unknown {",
        "    try {",
        "      return { parsed: true, document: JSON.parse(text) };",
        "    } catch {",
        "      return { parsed: false };",
        "    }",
        "  }",
        "  discarded(path: string): unknown {",
        "    try {",
        "      return { facts: this.io.readFile(path) };",
        "    } catch {",
        "      return { refusal: null };",
        "    }",
        "  }",
        "  quiet(path: string): void {",
        "    try {",
        "      this.io.remove(path);",
        "    } catch {",
        "      return;",
        "    }",
        "  }",
        "  made(folder: string, mkdirSync: (p: string) => void): string | null {",
        "    try {",
        "      mkdirSync(folder);",
        "      return folder;",
        "    } catch {",
        "      return null;",
        "    }",
        "  }",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoEmptyAnswerOnFailedCall(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-empty-answer-on-failed-call", (root) =>
        new NoEmptyAnswerOnFailedCall(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison(
        "no-empty-answer-on-failed-call-sensor-structure",
        (root) =>
          new NoEmptyAnswerOnFailedCall(root, [SENSOR_STRUCTURE]).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
