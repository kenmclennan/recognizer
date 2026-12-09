import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const WORKFLOW = parse(
  readFileSync(
    fileURLToPath(
      new URL("../../.github/workflows/tap-smoke.yml", import.meta.url),
    ),
    "utf8",
  ),
);
const SERVED_TAG = ["${{", "steps.served.outputs.tag", "}}"].join(" ");
const STEPS = WORKFLOW.jobs.smoke.steps;
const SMOKE_STEPS = STEPS.filter((step) =>
  step.run?.includes("tools/scripts/tap-smoke.mjs"),
);

describe("tap-smoke.yml", () => {
  it("checks the served release out into its own folder, never over the workspace", () => {
    const served = STEPS.find((step) => step.with?.ref === SERVED_TAG);

    expect(served).toBeDefined();
    expect(served.with.path).toBeTruthy();
    expect(served.with.path).not.toBe(".");
  });

  it("runs main's script against the served folder unless a Release run started it", () => {
    const served = STEPS.find((step) => step.with?.ref === SERVED_TAG);
    const against = SMOKE_STEPS.filter(
      (step) => step.if === "github.event_name != 'workflow_run'",
    );

    expect(against).toHaveLength(1);
    expect(against[0].run).toBe(
      `node tools/scripts/tap-smoke.mjs "$PWD/${served.with.path}"`,
    );
  });

  it("runs the script against the workspace on a Release workflow_run", () => {
    const own = SMOKE_STEPS.filter(
      (step) => step.if === "github.event_name == 'workflow_run'",
    );

    expect(own).toHaveLength(1);
    expect(own[0].run).toBe('node tools/scripts/tap-smoke.mjs "$PWD"');
    expect(SMOKE_STEPS).toHaveLength(2);
  });
});
