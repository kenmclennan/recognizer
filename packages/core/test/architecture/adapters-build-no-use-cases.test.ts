import { describe, expect, it } from "vitest";
import { adaptersBuildNoUseCases } from "./adapters-build-no-use-cases.js";
import {
  realTreeComparison,
  WORKED_EXAMPLE,
  writeTree,
} from "./fixture-tree.js";

const USE_CASE =
  "packages/core/src/application/plugins/discover-plugins/discover-plugins.use-case.ts";

describe("adapters build no use cases", () => {
  it("reports nothing in the worked example, which builds no use case", () => {
    expect(adaptersBuildNoUseCases(writeTree(WORKED_EXAMPLE))).toEqual([]);
  });

  it("reports a use case built in a CLI adapter, a structure sensor adapter or the app", () => {
    const root = writeTree({
      [USE_CASE]: "export class DiscoverPluginsUseCase {}\n",
      "packages/cli/src/adapters/plugins/installed-scanners.ts":
        "const found = new DiscoverPluginsUseCase(ports).discover();\n",
      "packages/sensor-structure/src/adapters/measure.ts":
        "const found = new DiscoverPluginsUseCase(ports);\n",
      "packages/app/src/main.ts":
        "const found = new DiscoverPluginsUseCase(ports);\n",
    });

    expect(adaptersBuildNoUseCases(root)).toEqual([
      "packages/app/src/main.ts: new DiscoverPluginsUseCase",
      "packages/cli/src/adapters/plugins/installed-scanners.ts: new DiscoverPluginsUseCase",
      "packages/sensor-structure/src/adapters/measure.ts: new DiscoverPluginsUseCase",
    ]);
  });

  it("reports nothing for a use case built outside the adapters, or a service built in an adapter", () => {
    const root = writeTree({
      [USE_CASE]: "export class DiscoverPluginsUseCase {}\n",
      "packages/core/src/application/services/clock.service.ts":
        "export class ClockService {}\n",
      "packages/cli/src/composition-root.ts":
        "const found = new DiscoverPluginsUseCase(ports);\n",
      "packages/cli/src/adapters/clock/clock-adapter.ts":
        "const clock = new ClockService();\n",
    });

    expect(adaptersBuildNoUseCases(root)).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      realTreeComparison(
        "adapters-build-no-use-cases",
        adaptersBuildNoUseCases,
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
