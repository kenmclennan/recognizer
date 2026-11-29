import { describe, expect, it } from "vitest";
import { Gate, typescriptScanner } from "../../../cli/test/support/index";
import { inProcessAppRoot } from "../in-process-root";
import { heldProgram } from "../look-root";
import {
  DESCRIBER_CONFIG,
  describerProgram,
  sampleFiles,
  sensorsOf,
  untilTogether,
} from "../rescan-support";

describe("an open that attaches to another window's scan before any cache exists", () => {
  it("draws the explorer when the scan ends without the idle block opening it, and posts no exited non-zero message", async () => {
    const gate = new Gate();

    gate.hold();

    const { config, programs } = sensorsOf({ alpha: {} });
    const root = await inProcessAppRoot({
      config: DESCRIBER_CONFIG + config,
      programs: {
        ...programs,
        "recognizer-scan-typescript": heldProgram(typescriptScanner(), gate),
        "recognizer-describe-fake": describerProgram(),
      },
      describing: { model: "m", batchSize: 3, confirmAboveUsd: 0 },
      files: sampleFiles(),
      alignedWallClock: true,
      folderKnown: false,
    });
    const other = root.second();

    other.send("scan.start", {
      repository: root.repository,
      describe: "stale",
      sense: ["alpha"],
    });
    root.assignFolder();

    expect(root.view.explorers).toHaveLength(0);

    gate.open();
    await untilTogether(root, other, () =>
      root.view.explorers.length === 1 ? true : undefined,
    );

    const texts = root.view.tray.posted.map((one) => one.input.text);

    expect(root.view.explorers).toHaveLength(1);
    expect(texts.some((text) => /exited non-zero/.test(text))).toBe(false);
  }, 120000);
});
