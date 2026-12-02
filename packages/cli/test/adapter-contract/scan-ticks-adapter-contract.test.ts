import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FakeScanTicks } from "../../../core/test/fakes/fake-scan-ticks.js";
import { ScanTicksAdapter } from "../../src/adapters/filesystem/scan-ticks-adapter.js";
import { ioOver } from "../app-settings-subject.js";
import { realAppStateSubject } from "../app-state-subject.js";
import {
  scanTicksCases,
  scanTicksLegacyCases,
  TICKS,
} from "../scan-ticks-cases.js";

scanTicksCases("ScanTicks contract (fake)", () => {
  const fake = new FakeScanTicks();

  return {
    repository: fake,
    place: (text) => fake.place(text),
    text: () =>
      fake.text ?? (fake.value === null ? null : JSON.stringify(fake.value)),
    leftovers: () => [],
  };
});

scanTicksCases("ScanTicks contract (real adapter)", () =>
  realAppStateSubject("scan-ticks.json", (io) => new ScanTicksAdapter(io)),
);

scanTicksLegacyCases("ScanTicks contract (fake)", () => {
  const fake = new FakeScanTicks();

  return {
    repository: fake,
    place: (text) => fake.place(text),
    text: () =>
      fake.text ?? (fake.value === null ? null : JSON.stringify(fake.value)),
    leftovers: () => [],
  };
});

scanTicksLegacyCases("ScanTicks contract (real adapter)", () =>
  realAppStateSubject("scan-ticks.json", (io) => new ScanTicksAdapter(io)),
);

describe("ScanTicks contract (real adapter) file", () => {
  it("a store into a folder that does not exist yet creates it", () => {
    const subject = realAppStateSubject(
      "scan-ticks.json",
      (io) => new ScanTicksAdapter(io),
    );

    expect(existsSync(subject.folder)).toBe(false);

    subject.repository.store({ "/repo": TICKS });

    expect(
      JSON.parse(readFileSync(join(subject.folder, "scan-ticks.json"), "utf8")),
    ).toEqual({ "/repo": TICKS });
  });

  it("the file is scan-ticks.json in the app config folder", () => {
    const subject = realAppStateSubject(
      "scan-ticks.json",
      (io) => new ScanTicksAdapter(io),
    );

    subject.repository.store({ "/repo": TICKS });

    expect(readFileSync(join(subject.folder, "scan-ticks.json"), "utf8")).toBe(
      `${JSON.stringify({ "/repo": TICKS }, null, 2)}\n`,
    );
  });

  it("the file is under HOME's Application Support folder when no override is set", () => {
    const written: string[] = [];
    const io = {
      ...ioOver(undefined, "/home/someone"),
      exists: () => false,
      writeFile: (path: string) => {
        written.push(path);
      },
      rename: (_from: string, to: string) => {
        written.push(to);
      },
      pid: () => 1,
    };

    new ScanTicksAdapter(io).store({});

    expect(written.at(-1)).toBe(
      "/home/someone/Library/Application Support/com.kenmclennan.recognizer/scan-ticks.json",
    );
  });
});
