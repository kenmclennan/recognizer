import { describe, expect, it } from "vitest";
import {
  type SuiteResult,
  type SuiteRunning,
  type SuiteStanding,
  SuiteStandingState,
  SuiteStandings,
} from "../../src/index.js";

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-11-12T12:00:00.000Z");

const standing = (over: Partial<SuiteStanding> = {}): SuiteStanding => ({
  name: "unit",
  kind: "ok",
  at: NOW - 3 * HOUR,
  measured: 0,
  total: 0,
  reason: null,
  ...over,
});

const stateOf = (
  one: SuiteStanding | undefined,
  now: number,
  running?: SuiteRunning | null,
  behind?: number,
) => new SuiteStandingState(one, now).state(running, behind);

const standingOf = (result: SuiteResult) =>
  (new SuiteStandings([result]).all() ?? [])[0] as SuiteStanding;

describe("suite states", () => {
  it("reads each status as its short text and full hover text", () => {
    expect(stateOf(standing(), NOW)).toEqual({
      kind: "ok",
      text: "3h",
      title: "current, 3 hours ago",
    });
    expect(
      stateOf(
        standing({
          name: "web",
          kind: "failed",
          at: NOW - 5 * MINUTE,
          reason: "no coverage report",
        }),
        NOW,
      ),
    ).toEqual({
      kind: "failed",
      text: "5m",
      title: "failed 5 minutes ago: no coverage report",
    });
    expect(
      stateOf(
        standing({
          kind: "partial",
          at: NOW - 2 * DAY,
          measured: 11,
          total: 29,
        }),
        NOW,
      ),
    ).toEqual({
      kind: "partial",
      text: "11/29",
      title: "11 of 29 functions, 2 days ago",
    });
    expect(stateOf(undefined, NOW)).toEqual({
      kind: "never",
      text: "never",
      title: "never run",
    });
  });

  it("reads a failed suite without a reason as its age alone", () => {
    expect(stateOf(standing({ kind: "failed", at: NOW - HOUR }), NOW)).toEqual({
      kind: "failed",
      text: "1h",
      title: "failed 1 hour ago",
    });
  });

  it("reads a never standing as never run", () => {
    expect(stateOf(standing({ kind: "never", at: null }), NOW)).toEqual({
      kind: "never",
      text: "never",
      title: "never run",
    });
  });

  it("reads an ok standing with no time as empty text and an empty age", () => {
    expect(stateOf(standing({ at: null }), NOW)).toEqual({
      kind: "ok",
      text: "",
      title: "current, ",
    });
  });

  it("reads a running suite first, with the count when it has one", () => {
    expect(
      stateOf(standing(), NOW, {
        suite: "unit",
        done: 11,
        total: 29,
      }),
    ).toEqual({ kind: "running", text: "11/29", title: "11 of 29 functions" });
    expect(
      stateOf(standing(), NOW, {
        suite: "unit",
        done: null,
        total: null,
      }),
    ).toEqual({ kind: "running", text: "running", title: "running" });
  });
});

describe("stale suites", () => {
  it("a_suite_with_changed_covered_files_is_stale", () => {
    expect(stateOf(standing(), NOW, null, 4)).toEqual({
      kind: "stale",
      text: "4 out of date",
      title: "4 files out of date, ran 3 hours ago",
    });
    expect(stateOf(standing(), NOW, null, 1).title).toBe(
      "1 file out of date, ran 3 hours ago",
    );
  });

  it("keeps a failed, partial, never or running suite as it is when files changed", () => {
    for (const kind of ["failed", "partial", "never"] as const) {
      expect(stateOf(standing({ kind }), NOW, null, 3).kind).toBe(kind);
    }

    expect(stateOf(undefined, NOW, null, 3).kind).toBe("never");
    expect(
      stateOf(standing(), NOW, { suite: "unit", done: 1, total: 2 }, 3).kind,
    ).toBe("running");
  });

  it("leaves an ok suite with nothing behind as current", () => {
    expect(stateOf(standing(), NOW, null, 0)).toEqual(stateOf(standing(), NOW));
    expect(stateOf(standing(), NOW).kind).toBe("ok");
  });
});

describe("suite standings", () => {
  const result = (over: Partial<SuiteResult> = {}): SuiteResult => ({
    name: "unit",
    status: "ok",
    ranAt: "2026-11-12T09:00:00.000Z",
    ...over,
  });

  it("reads the instant a suite ran as epoch milliseconds", () => {
    expect(standingOf(result()).at).toBe(
      Date.parse("2026-11-12T09:00:00.000Z"),
    );
  });

  it("reads a missing or unparseable time as null", () => {
    expect(standingOf(result({ ranAt: null })).at).toBeNull();
    expect(standingOf(result({ ranAt: "yesterday-ish" })).at).toBeNull();
  });

  it("defaults the counts to 0 and the reason to null", () => {
    expect(standingOf(result())).toMatchObject({
      name: "unit",
      kind: "ok",
      measured: 0,
      total: 0,
      reason: null,
    });
    expect(
      standingOf(
        result({ status: "failed", measured: 9, total: 12, reason: "boom" }),
      ),
    ).toMatchObject({ kind: "failed", measured: 9, total: 12, reason: "boom" });
  });

  it("answers null for no results and keeps the order of a list", () => {
    expect(new SuiteStandings(undefined).all()).toBeNull();
    expect(
      new SuiteStandings([
        result({ name: "web" }),
        result({ name: "unit", status: "never", ranAt: null }),
      ])
        .all()
        ?.map(({ name, kind }) => [name, kind]),
    ).toEqual([
      ["web", "ok"],
      ["unit", "never"],
    ]);
  });
});
