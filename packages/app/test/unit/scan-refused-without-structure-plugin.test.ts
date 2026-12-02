import { afterEach, describe, expect, it } from "vitest";
import { disposeRoots, untilHolds } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";
import { sampleFiles, sensorsOf } from "../rescan-support";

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
        analysis: true,
        sensors: false,
        ticked: [],
        remembered: false,
      },
    });

    const posted = await untilHolds(root.service, () =>
      root.view.tray.posted
        .map((one) => one.input.text)
        .find((text) => text.startsWith("Scan refused")),
    );

    expect(posted).toContain("recognizer-sense-structure is not installed");

    const shown = await untilHolds(root.service, () =>
      root.view.messages.find((one) => one.isError),
    );

    expect(shown.text).toContain("recognizer-sense-structure is not installed");
  });
});
