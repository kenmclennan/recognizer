import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { decide, fetchRuns, waitForVerdict } from "./ci-gate.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

function done(name, conclusion) {
  return { name, status: "completed", conclusion };
}

describe("ci-gate decision", () => {
  it("passes when every check succeeded", () => {
    expect(decide([done("a", "success"), done("b", "success")])).toEqual({
      verdict: "pass",
      names: [],
    });
  });

  it("passes skipped and neutral checks", () => {
    expect(decide([done("a", "skipped"), done("b", "neutral")]).verdict).toBe(
      "pass",
    );
  });

  it.each(["failure", "cancelled", "timed_out", "action_required"])(
    "fails naming a check that concluded %s",
    (conclusion) => {
      expect(
        decide([done("a", "success"), done("broken", conclusion)]),
      ).toEqual({ verdict: "fail", names: ["broken"] });
    },
  );

  it("waits while a check has not completed", () => {
    expect(
      decide([
        done("a", "success"),
        { name: "slow", status: "in_progress", conclusion: null },
        { name: "queued", status: "queued", conclusion: null },
      ]),
    ).toEqual({ verdict: "wait", names: ["slow", "queued"] });
  });

  it("ignores its own run", () => {
    expect(
      decide([
        { name: "ci-gate", status: "in_progress", conclusion: null },
        done("a", "success"),
      ]).verdict,
    ).toBe("pass");
  });

  it("passes with no other check runs", () => {
    expect(decide([]).verdict).toBe("pass");
  });
});

describe("ci-gate workflow runs", () => {
  it("waits when every visible job is complete but a workflow run is still in progress", () => {
    expect(
      decide([
        done("test", "success"),
        { name: "check", status: "in_progress", conclusion: null },
      ]),
    ).toEqual({ verdict: "wait", names: ["check"] });
  });

  it("reads every page of workflow runs for the head sha", async () => {
    const urls = [];
    const pages = [
      {
        total_count: 3,
        workflow_runs: [done("a", "success"), done("b", "success")],
      },
      { total_count: 3, workflow_runs: [done("c", "failure")] },
    ];

    const runs = await fetchRuns("o/r", "abc", "t", async (url) => {
      urls.push(url);

      return { ok: true, json: async () => pages.shift() };
    });

    expect(runs.map((run) => run.name)).toEqual(["a", "b", "c"]);
    expect(urls[0]).toContain("/repos/o/r/actions/runs?head_sha=abc");
  });
});

describe("ci-gate waiting", () => {
  it("polls until the other checks complete, then returns the verdict", async () => {
    const reads = [
      [{ name: "slow", status: "queued", conclusion: null }],
      [{ name: "slow", status: "in_progress", conclusion: null }],
      [done("slow", "success")],
    ];
    const sleeps = [];

    const result = await waitForVerdict({
      read: async () => reads.shift(),
      sleep: async (ms) => sleeps.push(ms),
      intervalMs: 10,
      timeoutMs: 100,
    });

    expect(result.verdict).toBe("pass");
    expect(sleeps).toEqual([10, 10]);
  });

  it("gives up naming the checks still running after the timeout", async () => {
    const result = await waitForVerdict({
      read: async () => [{ name: "slow", status: "in_progress" }],
      sleep: async () => {},
      intervalMs: 10,
      timeoutMs: 30,
    });

    expect(result).toEqual({ verdict: "timeout", names: ["slow"] });
  });
});

describe("ci-gate workflow", () => {
  const workflow = parse(
    readFileSync(`${ROOT}.github/workflows/ci-gate.yml`, "utf8"),
  );

  it("runs on every pull request, with no paths filter", () => {
    expect(workflow.on.pull_request).toBeNull();
  });

  it("has one job whose check name is ci-gate", () => {
    expect(Object.keys(workflow.jobs)).toEqual(["ci-gate"]);
    expect(workflow.jobs["ci-gate"].name ?? "ci-gate").toBe("ci-gate");
  });
});
