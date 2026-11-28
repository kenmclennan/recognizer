import { describe, expect, it } from "vitest";
import {
  headerOf,
  type PluginManifestFacts,
  requiredCommands,
  resolveRealPlugins,
} from "../real/real-plugins";

const REQUIRED = ["recognizer-scan-python", "recognizer-sense-crap"];

function facts(protocol: number, version = "1.2.3"): PluginManifestFacts {
  return {
    version,
    protocol,
    install: "brew upgrade kenmclennan/tap/the-formula",
  };
}

function resolve(
  options: Partial<Parameters<typeof resolveRealPlugins>[0]> = {},
) {
  return resolveRealPlugins({
    required: REQUIRED,
    which: (command) => `/installed/${command}`,
    override: null,
    exists: () => false,
    manifest: () => facts(4),
    current: 4,
    ...options,
  });
}

describe("resolving the plugins for the real-plugin run", () => {
  it("names_every_missing_plugin_with_its_install_line", () => {
    expect(() =>
      resolve({
        which: () => null,
        installLine: (command) => `brew install kenmclennan/tap/${command}`,
      }),
    ).toThrow(
      /recognizer-scan-python is not installed: brew install kenmclennan\/tap\/recognizer-scan-python[\s\S]*recognizer-sense-crap is not installed: brew install kenmclennan\/tap\/recognizer-sense-crap/,
    );
  });

  it("resolves_some_and_names_only_the_missing", () => {
    let message = "";

    try {
      resolve({
        which: (command) =>
          command === "recognizer-sense-crap" ? null : `/installed/${command}`,
      });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain("recognizer-sense-crap is not installed");
    expect(message).not.toContain("recognizer-scan-python is not installed");
    expect(message).toContain("Resolved: recognizer-scan-python (installed)");
  });

  it("override_folder_wins_over_the_installed_command", () => {
    const resolution = resolve({
      override: "/built/bin",
      exists: (path) => path === "/built/bin/recognizer-sense-crap",
    });

    expect(resolution.sources).toEqual([
      {
        command: "recognizer-scan-python",
        path: "/installed/recognizer-scan-python",
        source: "installed",
      },
      {
        command: "recognizer-sense-crap",
        path: "/built/bin/recognizer-sense-crap",
        source: "override",
      },
    ]);
    expect(headerOf(resolution.sources)).toContain(
      "recognizer-sense-crap /built/bin/recognizer-sense-crap override",
    );
  });

  it("names_an_incompatible_plugin_with_version_and_protocols", () => {
    let message = "";

    try {
      resolve({
        manifest: (path) =>
          path.endsWith("recognizer-scan-python")
            ? facts(1, "0.1.2")
            : facts(4),
      });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain("recognizer-scan-python 0.1.2");
    expect(message).toContain("protocol 1");
    expect(message).toContain("protocols 3 and 4");
    expect(message).toContain("brew upgrade kenmclennan/tap/the-formula");
    expect(message).not.toContain("recognizer-sense-crap 1.2.3 speaks");
  });

  it("accepts_the_previous_protocol", () => {
    const resolution = resolve({ manifest: () => facts(3) });

    expect(resolution.sources.map(({ command }) => command)).toEqual(REQUIRED);
  });

  it("reports_missing_and_incompatible_together", () => {
    let message = "";

    try {
      resolve({
        which: (command) =>
          command === "recognizer-sense-crap" ? null : `/installed/${command}`,
        manifest: () => facts(1, "0.1.2"),
      });
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain("recognizer-sense-crap is not installed");
    expect(message).toContain("recognizer-scan-python 0.1.2 speaks protocol 1");
  });

  it("requires_the_scanners_and_sensors_only", () => {
    expect(
      requiredCommands({
        units: [
          {
            formulae: [
              { formula: "a", command: "recognizer-scan-python" },
              { formula: "b", command: "recognizer-sense-crap" },
              { formula: "c", command: "recognizer-describe-claude" },
            ],
          },
        ],
      }),
    ).toEqual(["recognizer-scan-python", "recognizer-sense-crap"]);
  });
});
