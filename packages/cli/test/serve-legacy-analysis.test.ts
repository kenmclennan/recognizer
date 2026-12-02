import { describe, expect, it } from "vitest";
import { estimateRequestOf } from "../src/serve/estimate-ops.js";
import { parseStart } from "../src/serve/start-request.js";
import { changeOf, ticksOf } from "../src/serve/ticks-ops.js";
import { ArgsError } from "../src/serve/wire.js";
import { serveRoot } from "./support/serve-root.js";

const TICKS = {
  describe: false,
  ticked: ["crap"],
  armed: [],
  onlyView: false,
  suites: {},
  folds: [],
};

describe("an analysis member from an older client", () => {
  it("a start with analysis true runs no sensor it does not name", () => {
    const bare = parseStart({ repository: "/repo", analysis: true });
    const named = parseStart({
      repository: "/repo",
      analysis: true,
      sense: ["crap"],
    });

    expect(bare.request.sensors).toBeNull();
    expect(bare.pending.sense).toEqual([]);
    expect(bare.flags).not.toContain("--sense");
    expect(named.pending.sense).toEqual(["crap"]);
  });

  it("an estimate with analysis true plans only the named sense list", () => {
    const request = estimateRequestOf({
      intent: { describe: false, analysis: true, sense: ["mutation"] },
      planWork: {},
      parts: [],
      work: {},
    });

    expect(request.intent).toEqual({ describe: false, sense: ["mutation"] });
  });

  it("ticks with an analysis member parse as if it were absent", () => {
    const plain = ticksOf(TICKS);

    expect(ticksOf({ ...TICKS, analysis: true })).toEqual(plain);
    expect(ticksOf({ ...TICKS, analysis: "yes" })).toEqual(plain);
  });

  it("an analysis tick change is refused as an unknown kind", () => {
    expect(() => changeOf({ kind: "analysis", ticked: false })).toThrow(
      ArgsError,
    );
  });

  it("ticks.write with an analysis member stores no analysis key", async () => {
    const served = serveRoot({ env: { RECOGNIZER_APP_CONFIG_DIR: "/cfg" } });

    await served.call("ticks.write", {
      repository: "/r",
      describe: false,
      analysis: true,
      ticked: ["crap"],
      onlyView: false,
    });

    const stored = JSON.parse(served.io.files.readFile("/cfg/scan-ticks.json"));

    expect(stored["/r"]).toBeDefined();
    expect(Object.hasOwn(stored["/r"], "analysis")).toBe(false);

    const read = await served.call("ticks.read", { repository: "/r" });

    expect(read.ok).toMatchObject({ ticked: ["crap"] });
    await served.close();
  });

  it("ticks.read maps a legacy record's analysis key into ticked and replies no analysis member", async () => {
    const served = serveRoot({ env: { RECOGNIZER_APP_CONFIG_DIR: "/cfg" } });

    served.io.files.writeFile(
      "/cfg/scan-ticks.json",
      JSON.stringify({
        "/r": {
          describe: false,
          analysis: true,
          ticked: ["crap"],
          only_view: false,
        },
      }),
    );

    const read = await served.call("ticks.read", { repository: "/r" });

    expect(read.ok).toMatchObject({
      ticked: ["structure", "crap"],
      remembered: true,
    });
    expect(Object.hasOwn(read.ok, "analysis")).toBe(false);
    await served.close();
  });
});
