import { afterEach, describe, expect, it } from "vitest";
import { disposeRoots, untilHolds } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";
import { afterOpen, sampleFiles, sensorsOf } from "../rescan-support";

describe("the first scan when the structure plugin is not installed", () => {
  afterEach(disposeRoots);

  it("ends with a refusal posted and shown, never waiting", async () => {
    const { config, programs } = sensorsOf({ alpha: {} });
    const root = await inProcessAppRoot({
      config,
      programs: {
        ...programs,
        "recognizer-sense-structure": undefined as never,
      },
      files: sampleFiles(),
      ticks: {
        describe: false,
        sensors: true,
        ticked: ["structure"],
        remembered: true,
      },
    });

    await afterOpen(root);
    root.view.explorer()?.host.run(null, {
      plan: {
        describe: false,
        describeAll: false,
        sense: ["structure"],
        modules: null,
      },
      dropped: [],
      modules: 0,
      idle: false,
      label: "Run structure",
      progress: "structure",
      names: true,
      work: {},
    });

    await root.service.signal(1500);

    const posted = await untilHolds(root.service, () =>
      root.view.tray.posted
        .map((one) => one.input.text)
        .find((text) => text.startsWith("Scan refused")),
    );

    expect(posted).toContain("recognizer-sense-structure is not installed");
  });
});
