import { describe, expect, it } from "vitest";
import type { PlannedWork } from "../../src/estimate-text";
import {
  createPlannedWork,
  declaredLogPath,
  fingerprint,
  workKey,
  workScopes,
} from "../../src/planned-work";
import type { WorkRequest } from "../../src/sensor-run";
import { plainSensor } from "../fixtures";

const SCOPE = {
  sensor: "mutation",
  modules: ["b.py", "a.py"],
  suites: ["unit"],
  stamp: "s1",
};

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function recordingPort() {
  const port = {
    work: new Map<string, PlannedWork | null>(),
    workRequests: [] as WorkRequest[],
    hold: null as Promise<void> | null,
    release: () => {},
    holdWork() {
      port.hold = new Promise<void>((resolve) => {
        port.release = resolve;
      });
    },
    async plannedWork(request: WorkRequest) {
      port.workRequests.push(request);

      if (port.hold !== null) {
        await port.hold;
      }

      return port.work.get(request.sensor) ?? null;
    },
  };

  return port;
}

describe("the planned work cache", () => {
  it("asks the port once for a scope however often it is ensured", async () => {
    const fake = recordingPort();

    fake.work.set("mutation", { unit: "functions", to_perform: 4 });

    const cache = createPlannedWork(fake, () => {});

    cache.ensure(SCOPE);
    cache.ensure({ ...SCOPE, modules: ["a.py", "b.py"] });
    await tick();

    expect(fake.workRequests).toEqual([
      { sensor: "mutation", modules: ["b.py", "a.py"], suites: ["unit"] },
    ]);
  });

  it("holds no answer while the port is pending, then the answer and a change call", async () => {
    const fake = recordingPort();
    let changed = 0;

    fake.work.set("mutation", { unit: "functions", to_perform: 4 });
    fake.holdWork();

    const cache = createPlannedWork(fake, () => {
      changed += 1;
    });

    cache.ensure(SCOPE);
    await tick();

    expect(cache.answers([SCOPE])).toEqual({});
    expect(changed).toBe(0);

    fake.release();
    await tick();

    expect(cache.answers([SCOPE])).toEqual({
      mutation: { unit: "functions", to_perform: 4 },
    });
    expect(changed).toBe(1);
  });

  it("asks again when the stamp changes and gives no answer for a sensor that has none", async () => {
    const fake = recordingPort();
    const cache = createPlannedWork(fake, () => {});

    cache.ensure(SCOPE);
    cache.ensure({ ...SCOPE, stamp: "s2" });
    await tick();

    expect(fake.workRequests).toHaveLength(2);
    expect(cache.answers([SCOPE])).toEqual({});
  });

  it("answers a port failure as an unavailable estimate with its reason, never as no work", async () => {
    const fake = recordingPort();
    const cache = createPlannedWork(
      {
        plannedWork: async () => {
          throw new Error("down");
        },
      },
      () => {},
    );

    cache.ensure(SCOPE);
    await tick();

    expect(cache.answers([SCOPE])).toEqual({});
    expect(cache.unavailable([SCOPE])).toEqual({ [SCOPE.sensor]: "down" });
    expect(fake.workRequests).toEqual([]);
  });
});

describe("workKey and fingerprint", () => {
  it("ignores the order of modules and suites", () => {
    expect(workKey({ ...SCOPE, modules: ["a.py", "b.py"] })).toBe(
      workKey(SCOPE),
    );
  });

  it("tells a whole-repository scope from a scoped one", () => {
    expect(workKey({ ...SCOPE, modules: null })).not.toBe(workKey(SCOPE));
  });

  it("gives equal text equal fingerprints and different text different ones", () => {
    expect(fingerprint("abc")).toBe(fingerprint("abc"));
    expect(fingerprint("abc")).not.toBe(fingerprint("abd"));
  });
});

describe("workScopes", () => {
  const plan = {
    sense: ["alpha", "beta", "gamma", "missing"],
    modules: ["a.py"],
    suites: { alpha: ["unit"] },
  };
  const installed = {
    status: "ok" as const,
    sensors: [
      plainSensor("alpha", { plannedWork: { verb: "mutate" } }),
      plainSensor("beta", { plannedWork: { verb: "check" } }),
      plainSensor("gamma"),
    ],
  };

  it("workScopes returns one scope per declaring sensor in the plan", () => {
    expect(workScopes(plan, installed, "s1")).toEqual([
      { sensor: "alpha", modules: ["a.py"], suites: ["unit"], stamp: "s1" },
      { sensor: "beta", modules: ["a.py"], suites: null, stamp: "s1" },
    ]);
  });

  it("workScopes returns nothing when the installed list is unavailable", () => {
    expect(workScopes(plan, null, "s1")).toEqual([]);
    expect(
      workScopes(plan, { status: "unavailable", reason: "x" }, "s1"),
    ).toEqual([]);
  });
});

describe("declaredLogPath", () => {
  it("takes the first test-running sensor that declares a log path", () => {
    expect(
      declaredLogPath({
        status: "ok",
        sensors: [
          plainSensor("a", { logPath: "no.log" }),
          plainSensor("b", { runsTests: true }),
          plainSensor("c", { runsTests: true, logPath: "c.log" }),
        ],
      }),
    ).toBe("c.log");
    expect(declaredLogPath(null)).toBeNull();
  });
});
