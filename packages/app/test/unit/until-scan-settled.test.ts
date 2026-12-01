import { describe, expect, it } from "vitest";
import { untilScanSettled } from "../app-harness";

describe("untilScanSettled", () => {
  it("untilScanSettled waits for the run end and a later adoption", async () => {
    const rounds = [
      { running: true, hostRunning: true, adoptions: 3 },
      { running: false, hostRunning: false, adoptions: 3 },
      { running: false, hostRunning: false, adoptions: 4 },
    ];
    let round = 0;
    let signals = 0;
    const asked: string[] = [];

    const root = {
      repository: "/repository",
      service: {
        signal: async () => {
          signals += 1;
          round = Math.min(round + 1, rounds.length - 1);
        },
        call: async (op: string) => {
          asked.push(op);

          return { ok: { running: rounds[round].running } };
        },
      },
      view: {
        explorer: () => ({
          host: { running: () => rounds[round].hostRunning },
        }),
      },
      adoptions: () => rounds[round].adoptions,
    };

    await untilScanSettled(root, 3);

    expect(round).toBe(2);
    expect(signals).toBeGreaterThanOrEqual(2);
    expect(asked.length).toBeGreaterThanOrEqual(2);
    expect(new Set(asked)).toEqual(new Set(["scan.status"]));
  });
});
