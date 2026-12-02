import { describe, expect, it } from "vitest";
import type { RunningScan, ScanRequest } from "../../src/index.js";
import { createFakes, scanOver } from "../fakes/container.js";

function request(): ScanRequest {
  return {
    repository: "/work/repository",
    mode: "full",
    sensors: null,
    describe: false,
    analysis: true,
    ignoreRetiredConfig: false,
    invocation: ["scan"],
  };
}

async function drain(scan: RunningScan) {
  for await (const _event of scan.events) {
  }

  return scan.outcome;
}

describe("a failed scan's marker", () => {
  it("a_failed_extract_entry_ends_the_marker_with_sensor_scan", async () => {
    const fakes = createFakes();

    fakes.scanners.languages.set("alpha", {
      modules: 3,
      edges: 2,
      fails: true,
    });

    await drain(scanOver(fakes).start(request()));

    const failure = fakes.lock.locks[0]?.failure;

    expect(failure).not.toBeNull();
    expect(failure?.sensor).toBe("scan");
    expect(failure?.reason).not.toBe("");
  });
});
