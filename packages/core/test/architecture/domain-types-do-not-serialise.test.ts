import { describe, expect, it } from "vitest";
import { DomainTypesDoNotSerialise } from "./domain-types-do-not-serialise.js";
import { FixtureTree, RealTree } from "./fixture-tree.js";

describe("a domain type neither serialises nor revives itself", () => {
  it("reports toJSON and static revivers on domain classes in core, the CLI, the app and the structure sensor", () => {
    const root = new FixtureTree({
      "packages/core/src/domain/configuration/config.value-object.ts": [
        "export class Config {",
        "  toJSON(): unknown {",
        "    return {};",
        "  }",
        "  static fromJson(value: unknown): Config {",
        "    return new Config();",
        "  }",
        "}",
        "",
      ].join("\n"),
      "packages/core/src/domain/run/folder-name.ts": [
        "export class FolderName {",
        "  static revive = (value: unknown) => new FolderName();",
        "}",
        "",
      ].join("\n"),
      "packages/cli/src/serve/state.value-object.ts":
        "export class State {\n  static fromJSON(): State {\n    return new State();\n  }\n}\n",
      "packages/app/src/panel.entity.ts":
        "export class Panel {\n  toJSON(): string {\n    return '';\n  }\n}\n",
      "packages/sensor-structure/src/domain/limit.value-object.ts":
        "export class Limit {\n  static fromWire(): Limit {\n    return new Limit();\n  }\n}\n",
    }).root;

    expect(new DomainTypesDoNotSerialise(root).violations()).toEqual([
      "packages/app/src/panel.entity.ts: Panel.toJSON",
      "packages/cli/src/serve/state.value-object.ts: State.fromJSON",
      "packages/core/src/domain/configuration/config.value-object.ts: Config.fromJson",
      "packages/core/src/domain/configuration/config.value-object.ts: Config.toJSON",
      "packages/core/src/domain/run/folder-name.ts: FolderName.revive",
      "packages/sensor-structure/src/domain/limit.value-object.ts: Limit.fromWire",
    ]);
  });

  it("reports nothing for wire mappings at adapters, instance readers or static writers", () => {
    const root = new FixtureTree({
      "packages/cli/src/serve/config-wire.ts": [
        "export class ConfigWireMapping {",
        "  toJSON(): unknown {",
        "    return {};",
        "  }",
        "  static fromJson(value: unknown): ConfigWireMapping {",
        "    return new ConfigWireMapping();",
        "  }",
        "}",
        "",
      ].join("\n"),
      "packages/core/src/domain/configuration/config.value-object.ts": [
        "export class Config {",
        "  fromJson(): void {}",
        "  static toJSON(): void {}",
        "  sensors(): unknown {",
        "    return {};",
        "  }",
        "}",
        "",
      ].join("\n"),
    }).root;

    expect(new DomainTypesDoNotSerialise(root).violations()).toEqual([]);
  });

  it("the real tree matches its baseline", () => {
    expect(
      new RealTree().comparison("domain-types-do-not-serialise", (root) =>
        new DomainTypesDoNotSerialise(root).violations(),
      ),
    ).toEqual({ unlisted: [], stale: [] });
  });
});
