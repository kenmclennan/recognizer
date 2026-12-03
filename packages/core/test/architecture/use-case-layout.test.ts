import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { UseCaseLayout } from "./use-case-layout.js";

const APPLICATION = "packages/core/src/application";

describe("the application layout is use-case folders and services folders", () => {
  it("reports the worked example's misplaced folders and files, a misnamed service file and a service without its class", () => {
    expect(
      new UseCaseLayout(new FixtureTree(WORKED_EXAMPLE).root).violations(),
    ).toEqual([
      `${APPLICATION}/history/internal: folder holds no internal.use-case.ts`,
      `${APPLICATION}/history/read-log: folder holds no read-log.port.ts`,
      `${APPLICATION}/history/services/stamp.service.ts: exports no class StampService`,
      `${APPLICATION}/services/retry.ts: not a .service.ts`,
    ]);
  });

  it("reports files outside use-case folders and strays inside them", () => {
    const root = new FixtureTree({
      [`${APPLICATION}/compose.ts`]: "export class Compose {}\n",
      [`${APPLICATION}/history/log.ts`]: "export class Log {}\n",
      [`${APPLICATION}/history/read-log/read-log.use-case.ts`]:
        "export class ReadLog {}\n",
      [`${APPLICATION}/history/read-log/read-log.port.ts`]:
        "export type ReadLog = {};\n",
      [`${APPLICATION}/history/read-log/helper.ts`]: "export {};\n",
      [`${APPLICATION}/history/read-log/nested/x.ts`]: "export {};\n",
      [`${APPLICATION}/history/services/nested/x.service.ts`]:
        "export class XService {}\n",
    }).root;

    expect(new UseCaseLayout(root).violations()).toEqual([
      `${APPLICATION}/compose.ts: not inside a subdomain`,
      `${APPLICATION}/history/log.ts: not inside a use-case folder`,
      `${APPLICATION}/history/read-log/helper.ts: not the folder's use case or port`,
      `${APPLICATION}/history/read-log/nested: not the folder's use case or port`,
      `${APPLICATION}/history/read-log/read-log.port.ts: exports no interface ReadLog`,
      `${APPLICATION}/history/read-log/read-log.use-case.ts: exports no class ReadLogUseCase`,
      `${APPLICATION}/history/services/nested: not a .service.ts`,
    ]);
  });

  it("accepts use-case folders and services folders in a subdomain and directly in application/", () => {
    const files = {
      [`${APPLICATION}/history/list-branches/list-branches.port.ts`]:
        "export interface ListBranches {}\n",
      [`${APPLICATION}/history/list-branches/list-branches.use-case.ts`]:
        "export class ListBranchesUseCase {}\n",
      [`${APPLICATION}/history/services/clock.service.ts`]:
        "export class ClockService {}\n",
      [`${APPLICATION}/services/retry-policy.service.ts`]:
        "export class RetryPolicyService {}\n",
    };
    const root = new FixtureTree(files).root;

    for (const path of Object.keys(files)) {
      expect(existsSync(join(root, path))).toBe(true);
    }

    expect(new UseCaseLayout(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("use-case-layout", (root) =>
        new UseCaseLayout(root).violations(),
      ),
    ).toEqual({
      unlisted: [],
      stale: [],
    });
  });
});
