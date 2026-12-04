import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { NoEmptyAnswerOnRejectedPromise } from "./no-empty-answer-on-rejected-promise.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";

describe("no rejected promise is answered with an empty value its caller reads as a real answer", () => {
  it("reports nothing in the worked example, which awaits nothing", () => {
    expect(
      new NoEmptyAnswerOnRejectedPromise(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual([]);
  });

  it("reports each catch or rejection handler whose empty answer is used, by its owner", () => {
    const root = new FixtureTree({
      "packages/app/src/sensor-loading.ts": [
        "export class SensorLoading {",
        "  constructor(private readonly port: any) {}",
        "  async hash(): Promise<string | null> {",
        "    return await this.port.readTestsHash().catch(() => null);",
        "  }",
        "  async rows(): Promise<unknown> {",
        "    const answer = await this.port.rows().catch(() => ({}));",
        "    return answer;",
        "  }",
        "  async held(): Promise<unknown> {",
        "    return this.port.held().then(",
        "      (held: string[]) => held,",
        "      () => [],",
        "    );",
        "  }",
        "  work(changed: (work: unknown) => void): void {",
        "    this.port",
        "      .plannedWork()",
        "      .catch(function () {",
        "        return undefined;",
        "      })",
        "      .then(changed);",
        "  }",
        "  async seen(): Promise<unknown> {",
        "    return this.port.seen().catch(() => new Map());",
        "  }",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoEmptyAnswerOnRejectedPromise(root).violations()).toEqual([
      "packages/app/src/sensor-loading.ts: SensorLoading.hash",
      "packages/app/src/sensor-loading.ts: SensorLoading.held",
      "packages/app/src/sensor-loading.ts: SensorLoading.rows.answer",
      "packages/app/src/sensor-loading.ts: SensorLoading.seen",
      "packages/app/src/sensor-loading.ts: SensorLoading.work",
    ]);
  });

  it("reports nothing for a handler that uses the error, rethrows, answers a value, or whose answer is discarded", () => {
    const root = new FixtureTree({
      "packages/app/src/sensor-loading.ts": [
        "export class SensorLoading {",
        "  constructor(private readonly port: any) {}",
        "  async reported(): Promise<unknown> {",
        "    return this.port.read().catch((error: Error) => ({ failed: error.message }));",
        "  }",
        "  async rethrown(): Promise<unknown> {",
        "    return this.port.read().catch(() => {",
        "      throw new Error('read failed');",
        "    });",
        "  }",
        "  async typed(): Promise<unknown> {",
        "    return this.port.read().catch(() => ({ status: 'unavailable' }));",
        "  }",
        "  stop(): void {",
        "    void this.port.unwatch().catch(() => undefined);",
        "    this.port.close().catch(() => null);",
        "  }",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new NoEmptyAnswerOnRejectedPromise(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("no-empty-answer-on-rejected-promise", (root) =>
        new NoEmptyAnswerOnRejectedPromise(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison(
        "no-empty-answer-on-rejected-promise-sensor-structure",
        (root) =>
          new NoEmptyAnswerOnRejectedPromise(root, [
            SENSOR_STRUCTURE,
          ]).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
