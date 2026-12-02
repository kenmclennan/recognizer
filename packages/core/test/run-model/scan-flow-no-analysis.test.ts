import { describe, expect, it } from "vitest";
import {
  type RunningScan,
  registrationFileName,
  type ScanEvent,
  type ScanRequest,
  serializeRegistration,
} from "../../src/index.js";
import { createFakes, scanOver } from "../fakes/container.js";

function request(overrides: Partial<ScanRequest> = {}): ScanRequest {
  return {
    repository: "/work/repository",
    mode: "full",
    sensors: null,
    describe: false,
    analysis: true,
    ignoreRetiredConfig: false,
    invocation: ["scan"],
    ...overrides,
  };
}

function register(fakes: ReturnType<typeof createFakes>, name: string) {
  const command = [`/registered/${name}`];

  fakes.sensors.installed.set(name, {
    name,
    runsTests: false,
    held: false,
    manifestCommand: [...command, "manifest"],
    runCommand: command,
  });
  fakes.pluginRegistrations.place(
    "user",
    registrationFileName("sensor", name),
    serializeRegistration({
      kind: "sensor",
      name,
      command,
      manifest: [...command, "manifest"],
    }),
    1,
  );
}

function world(registerStructure: boolean) {
  const fakes = createFakes();

  fakes.scanners.languages.set("alpha", { modules: 3, edges: 2, fails: false });
  register(fakes, "tally");

  if (registerStructure) {
    register(fakes, "structure");
  }

  return fakes;
}

async function drain(scan: RunningScan) {
  const events: ScanEvent[] = [];

  for await (const event of scan.events) {
    events.push(event);
  }

  return { events, outcome: await scan.outcome };
}

function shape(events: ScanEvent[]) {
  return events.map((event) => ({
    type: event.type,
    name: "name" in event ? event.name : undefined,
  }));
}

describe("a scan without the built-in analysis", () => {
  it("a scan emits no analysis event and runs structure through the sensor phase", async () => {
    const fakes = world(true);
    const run = await drain(
      scanOver(fakes).start(
        request({ sensors: [{ name: "structure" }], analysis: true }),
      ),
    );

    expect(run.outcome).toEqual({ status: "finished" });
    expect(fakes.sensors.ran.map((one) => one.name)).toEqual(["structure"]);
    expect(
      run.events.some(
        (event) =>
          event.type === "entry" &&
          event.phase === "sense" &&
          event.entry.name === "structure" &&
          event.entry.outcome === "ok",
      ),
    ).toBe(true);
    expect(run.events.some((event) => event.type === "analysis")).toBe(false);
    expect(
      fakes.runLog.runLogs
        .flatMap((log) => log.phases ?? [])
        .map((p) => p.phase),
    ).not.toContain("analysis");

    const again = await drain(
      scanOver(world(true)).start(
        request({ sensors: [{ name: "structure" }], analysis: false }),
      ),
    );

    expect(shape(again.events)).toEqual(shape(run.events));
  });

  it("a scan naming structure with none registered refuses as an unknown sensor", async () => {
    const fakes = world(false);
    const refused = await drain(
      scanOver(fakes).start(request({ sensors: [{ name: "structure" }] })),
    );

    expect(refused.outcome).toMatchObject({
      status: "failed",
      reason: "invalid-request",
    });
    expect(JSON.stringify(refused.outcome)).toContain(
      "no such sensor: structure",
    );
  });
});
