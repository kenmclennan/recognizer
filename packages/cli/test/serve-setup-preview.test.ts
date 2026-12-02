import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildChanges, type Survey } from "@recognizer/core";
import { describe, expect, it } from "vitest";
import { REPO } from "./helpers.js";
import { typescriptScenario } from "./support/index.js";

const loom = JSON.parse(
  readFileSync(
    join(REPO, "schema/setup-survey-examples/valid/loom.json"),
    "utf8",
  ),
) as Survey;

const choices = {
  analysis: { on: true, limits: { long_function: 30 } },
  runners: [{ name: "engine" }, { name: "app" }, { name: "tauri" }],
  tools: ["cargo-llvm-cov"],
};

type Preview = {
  changes: { id: string }[];
  dropped: unknown[];
  rehearsal: { id: string }[];
};

describe("recognizer serve: setup preview", () => {
  it("answers the loom survey's changes, dropped runners and Run once list for the choices sent", async () => {
    const { root } = typescriptScenario();
    const reply = await root.call("setup.preview", { survey: loom, choices });
    const preview = reply.ok as Preview;

    expect(Object.keys(preview)).toEqual(["changes", "dropped", "rehearsal"]);
    expect(preview.changes.map((change) => change.id)).toEqual([
      "tool-cargo-llvm-cov",
      "tests-tauri",
    ]);
    expect(preview.dropped).toEqual([
      { runner: "engine", tool: "@vitest/coverage-v8" },
      { runner: "app", tool: "@vitest/coverage-v8" },
    ]);
    expect(preview.rehearsal.map((change) => change.id)).toEqual([
      "tool-cargo-llvm-cov",
      "tests-tauri",
    ]);
    expect(preview.changes).toEqual(buildChanges(loom, choices).changes);

    await root.close();
  });

  it("answers the same preview for a survey whose checks still carry limits", async () => {
    const { root } = typescriptScenario();
    const legacy = {
      ...loom,
      checks: loom.checks.map((check, index) => ({
        ...check,
        limits:
          index === 0
            ? [
                {
                  key: "sensors.structure.warnings.long_function.limit",
                  label: "long_function",
                  default: 20,
                  current: null,
                },
              ]
            : [],
      })),
    };

    const current = await root.call("setup.preview", { survey: loom, choices });
    const old = await root.call("setup.preview", { survey: legacy, choices });

    expect((current.ok as Preview).changes).not.toEqual([]);
    expect(old.ok).toEqual(current.ok);

    await root.close();
  });

  it("refuses a survey or choices that is not an object", async () => {
    const { root } = typescriptScenario();
    const cases = [
      { args: { choices: {} }, reason: "survey must be an object" },
      { args: { survey: [], choices: {} }, reason: "survey must be an object" },
      {
        args: { survey: loom, choices: "x" },
        reason: "choices must be an object",
      },
    ];

    for (const { args, reason } of cases) {
      const reply = await root.call("setup.preview", args);

      expect(reply.ok).toBeUndefined();
      expect(String(reply.error)).toContain(reason);
    }

    await root.close();
  });
});
