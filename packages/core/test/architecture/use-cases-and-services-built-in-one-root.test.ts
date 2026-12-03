import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { SENSOR_STRUCTURE } from "./source-tree.js";
import { UseCasesAndServicesBuiltInOneRoot } from "./use-cases-and-services-built-in-one-root.js";

describe("use cases and services are built only in the composition root", () => {
  it("reports nothing in the worked example, which declares use cases and services but builds none", () => {
    expect(
      new UseCasesAndServicesBuiltInOneRoot(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual([]);
  });

  it("reports each construction of a use case or service declared in core, the CLI, the app or the structure sensor", () => {
    const root = new FixtureTree({
      "packages/core/src/application/history/list-branches/list-branches.use-case.ts":
        "export class ListBranchesUseCase {}\n",
      "packages/core/src/application/services/clock.service.ts":
        "export class ClockService {}\n",
      "packages/sensor-structure/src/measure.service.ts":
        "export class MeasureService {}\n",
      "packages/core/src/application/compose.ts": [
        "const clock = new ClockService();",
        "const list = new ListBranchesUseCase(clock);",
        "",
      ].join("\n"),
      "packages/cli/src/serve/service.ts":
        "const list = given ?? new ListBranchesUseCase(new ClockService());\n",
      "packages/app/src/explorer.ts": "const measure = new MeasureService();\n",
    }).root;

    expect(new UseCasesAndServicesBuiltInOneRoot(root).violations()).toEqual([
      "packages/app/src/explorer.ts: new MeasureService",
      "packages/cli/src/serve/service.ts: new ClockService",
      "packages/cli/src/serve/service.ts: new ListBranchesUseCase",
      "packages/core/src/application/compose.ts: new ClockService",
      "packages/core/src/application/compose.ts: new ListBranchesUseCase",
    ]);
  });

  it("reports nothing built in a composition root the one-composition-root baseline names as a permanent exclusion", () => {
    const root = new FixtureTree({
      "packages/core/src/application/run/run-scan/run-scan.use-case.ts":
        "export class RunScanUseCase {}\n",
      "packages/core/src/application/services/clock.service.ts":
        "export class ClockService {}\n",
      "packages/cli/src/composition-root.ts":
        "const run = new RunScanUseCase(new ClockService());\n",
      "packages/app/src/main.ts": "const clock = new ClockService();\n",
    }).root;

    expect(new UseCasesAndServicesBuiltInOneRoot(root).violations()).toEqual(
      [],
    );
  });

  it("reports nothing built in the structure sensor's composition root, and a build anywhere else in the sensor", () => {
    const root = new FixtureTree({
      "packages/core/src/application/analysis/services/structure-measuring.service.ts":
        "export class StructureMeasuringService {}\n",
      "packages/sensor-structure/src/composition-root.ts":
        "const measuring = new StructureMeasuringService();\n",
      "packages/sensor-structure/src/measure.ts":
        "const measuring = new StructureMeasuringService();\n",
    }).root;

    expect(
      new UseCasesAndServicesBuiltInOneRoot(root, [
        SENSOR_STRUCTURE,
      ]).violations(),
    ).toEqual([
      "packages/sensor-structure/src/measure.ts: new StructureMeasuringService",
    ]);
  });

  it("reports nothing for classes passed in, classes of other roles or services declared outside the scanned source", () => {
    const root = new FixtureTree({
      "packages/core/src/application/services/clock.service.ts":
        "export class ClockService {}\n",
      "packages/cli/src/serve/wire.ts": [
        'import { WorkerService } from "worker-library";',
        "export class Wire {",
        "  constructor(private readonly clock: ClockService) {}",
        "  cache = new Map<string, string>();",
        "  worker = new WorkerService();",
        "  failure = new ServiceError();",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new UseCasesAndServicesBuiltInOneRoot(root).violations()).toEqual(
      [],
    );
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison(
        "use-cases-and-services-built-in-one-root",
        (root) => new UseCasesAndServicesBuiltInOneRoot(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });

  it("the structure sensor's tree matches its baseline", () => {
    expect(
      new RealTree().comparison(
        "use-cases-and-services-built-in-one-root-sensor-structure",
        (root) =>
          new UseCasesAndServicesBuiltInOneRoot(root, [
            SENSOR_STRUCTURE,
          ]).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
