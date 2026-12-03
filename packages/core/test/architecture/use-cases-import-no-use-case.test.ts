import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { UseCasesImportNoUseCase } from "./use-cases-import-no-use-case.js";

const HISTORY = "packages/core/src/application/history";

describe("no use case imports another", () => {
  it("reports the worked example's import of another use case, not of its own port or a service", () => {
    expect(
      new UseCasesImportNoUseCase(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual([
      `${HISTORY}/list-branches/list-branches.use-case.ts: imports ${HISTORY}/read-log/read-log.use-case.ts`,
    ]);
  });

  it("reports re-exports, dynamic imports and import types across subdomains", () => {
    const root = new FixtureTree({
      [`${HISTORY}/show-log.ts`]: [
        'export { readLog } from "./read-log.js";',
        'const later = () => import("../run/start-run.js");',
        'type Kind = import("../run/start-run.js").Kind;',
        'import { CommitId } from "../../domain/history/commit-id.js";',
        'import type { Port } from "./ports/port.js";',
        'import { pick } from "./internal/pick.js";',
        'import { share } from "../shared/share.js";',
        "",
      ].join("\n"),
      [`${HISTORY}/read-log.ts`]: "export const readLog = 1;\n",
      [`${HISTORY}/ports/port.ts`]: "export interface Port {}\n",
      [`${HISTORY}/internal/pick.ts`]: "export const pick = 1;\n",
      "packages/core/src/application/shared/share.ts":
        "export const share = 1;\n",
      "packages/core/src/application/run/start-run.ts":
        "export type Kind = string;\n",
    }).root;

    expect(new UseCasesImportNoUseCase(root).violations()).toEqual([
      `${HISTORY}/show-log.ts: imports packages/core/src/application/history/read-log.ts`,
      `${HISTORY}/show-log.ts: imports packages/core/src/application/run/start-run.ts`,
      `${HISTORY}/show-log.ts: imports packages/core/src/application/run/start-run.ts`,
    ]);
  });

  it("reports nothing for a use case importing its port, a service and the domain", () => {
    const path = `${HISTORY}/list-branches/list-branches.use-case.ts`;
    const root = new FixtureTree({
      [path]: [
        'import type { ListBranches } from "./list-branches.port.js";',
        'import { ClockService } from "../services/clock.service.js";',
        'import { RetryService } from "../../services/retry.service.js";',
        'import { Branch } from "../../../domain/history/branch.entity.js";',
        "export class ListBranchesUseCase {}",
        "",
      ].join("\n"),
      [`${HISTORY}/list-branches/list-branches.port.ts`]:
        "export interface ListBranches {}\n",
      [`${HISTORY}/services/clock.service.ts`]:
        "export class ClockService {}\n",
      "packages/core/src/application/services/retry.service.ts":
        "export class RetryService {}\n",
      "packages/core/src/domain/history/branch.entity.ts":
        "export class Branch {}\n",
    }).root;

    expect(existsSync(join(root, path))).toBe(true);
    expect(new UseCasesImportNoUseCase(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("use-cases-import-no-use-case", (root) =>
        new UseCasesImportNoUseCase(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
