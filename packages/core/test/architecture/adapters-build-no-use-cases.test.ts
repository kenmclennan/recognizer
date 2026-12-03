import { describe, expect, it } from "vitest";
import { AdaptersBuildNoUseCases } from "./adapters-build-no-use-cases.js";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";

const USE_CASE =
  "packages/core/src/application/plugins/discover-plugins/discover-plugins.use-case.ts";

describe("adapters build no use cases", () => {
  it("reports nothing in the worked example, which builds no use case", () => {
    expect(
      new AdaptersBuildNoUseCases(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual([]);
  });

  it("reports a use case built in a CLI adapter, a structure sensor adapter or the app", () => {
    const root = new FixtureTree({
      [USE_CASE]: "export class DiscoverPluginsUseCase {}\n",
      "packages/cli/src/adapters/plugins/installed-scanners.ts":
        "const found = new DiscoverPluginsUseCase(ports).discover();\n",
      "packages/sensor-structure/src/adapters/measure.ts":
        "const found = new DiscoverPluginsUseCase(ports);\n",
      "packages/app/src/main.ts":
        "const found = new DiscoverPluginsUseCase(ports);\n",
    }).root;

    expect(new AdaptersBuildNoUseCases(root).violations()).toEqual([
      "packages/app/src/main.ts: new DiscoverPluginsUseCase",
      "packages/cli/src/adapters/plugins/installed-scanners.ts: new DiscoverPluginsUseCase",
      "packages/sensor-structure/src/adapters/measure.ts: new DiscoverPluginsUseCase",
    ]);
  });

  it("reports nothing for a use case built outside the adapters, or a service built in an adapter", () => {
    const root = new FixtureTree({
      [USE_CASE]: "export class DiscoverPluginsUseCase {}\n",
      "packages/core/src/application/services/clock.service.ts":
        "export class ClockService {}\n",
      "packages/cli/src/composition-root.ts":
        "const found = new DiscoverPluginsUseCase(ports);\n",
      "packages/cli/src/adapters/clock/clock-adapter.ts":
        "const clock = new ClockService();\n",
    }).root;

    expect(new AdaptersBuildNoUseCases(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("adapters-build-no-use-cases", (root) =>
        new AdaptersBuildNoUseCases(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
