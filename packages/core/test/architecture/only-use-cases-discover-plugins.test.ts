import { describe, expect, it } from "vitest";
import { FixtureTree, RealTree, WORKED_EXAMPLE } from "./fixture-tree.js";
import { OnlyUseCasesDiscoverPlugins } from "./only-use-cases-discover-plugins.js";

const DISCOVERS =
  "const found = new RegisteredPluginSet(registered).discover(reader, facts, kinds);\n";

describe("only use cases discover plugins", () => {
  it("reports nothing in the worked example, which discovers no plugin", () => {
    expect(
      new OnlyUseCasesDiscoverPlugins(
        new FixtureTree(WORKED_EXAMPLE).root,
      ).violations(),
    ).toEqual([]);
  });

  it("reports a registered plugin set discovered in a CLI module, an adapter, the app, the structure sensor or the domain", () => {
    const root = new FixtureTree({
      "packages/cli/src/published-languages.ts": DISCOVERS,
      "packages/cli/src/adapters/plugins/installed-scanners.ts": DISCOVERS,
      "packages/app/src/main.ts": DISCOVERS,
      "packages/sensor-structure/src/composition-root.ts": DISCOVERS,
      "packages/core/src/domain/plugins/plugin-catalog.entity.ts": DISCOVERS,
    }).root;

    expect(new OnlyUseCasesDiscoverPlugins(root).violations()).toEqual([
      "packages/app/src/main.ts: RegisteredPluginSet.discover",
      "packages/cli/src/adapters/plugins/installed-scanners.ts: RegisteredPluginSet.discover",
      "packages/cli/src/published-languages.ts: RegisteredPluginSet.discover",
      "packages/core/src/domain/plugins/plugin-catalog.entity.ts: RegisteredPluginSet.discover",
      "packages/sensor-structure/src/composition-root.ts: RegisteredPluginSet.discover",
    ]);
  });

  it("reports nothing for a use case that discovers, or another discover call outside one", () => {
    const root = new FixtureTree({
      "packages/core/src/application/scanning/discover-scanners/discover-scanners.use-case.ts":
        DISCOVERS,
      "packages/cli/src/plugins-command.ts":
        "const found = new DiscoverPluginsUseCase(ports).discover();\n",
    }).root;

    expect(new OnlyUseCasesDiscoverPlugins(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("only-use-cases-discover-plugins", (root) =>
        new OnlyUseCasesDiscoverPlugins(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
