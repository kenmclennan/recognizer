import { describe, expect, it } from "vitest";
import { untilHolds } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";
import { afterOpen, sensorsOf } from "../rescan-support";

const FRESH = {
  describe: false,
  sensors: true,
  ticked: null,
  remembered: false,
};

async function open(options: Parameters<typeof inProcessAppRoot>[0] = {}) {
  const { config, programs } = sensorsOf({ alpha: {} });
  const root = await inProcessAppRoot({
    config,
    programs,
    ticks: FRESH,
    ...options,
  });
  const opened = await afterOpen(root);
  const host = root.view.explorer()?.host;

  if (host === undefined) {
    throw new Error("no explorer after open");
  }

  return { root, opened, host };
}

const records = (root: Awaited<ReturnType<typeof inProcessAppRoot>>) =>
  root.io.files
    .list(`${root.repository}/.recognizer/cache/log`)
    .map((path: string) =>
      JSON.parse(root.io.files.readBytes(path).toString()),
    );

describe("rescanner harness seams", () => {
  it("answers a refresh after a file edit through the service", async () => {
    const { root, host } = await open();
    const before = root.lines.length;

    root.io.files.writeFile(
      `${root.repository}/api/src/b.ts`,
      "export const b = 2;\n",
    );
    host.refresh();
    await untilHolds(root.service, () =>
      root.lines.length > before ? true : undefined,
    );

    expect(root.lines.slice(before).some((line) => line.ok !== undefined)).toBe(
      true,
    );
  });

  it("refuses a repository with no commit for the structure sensor and records the refusal", async () => {
    const root = await inProcessAppRoot({
      config: "sensors:\n  structure: {}\n",
      ticks: FRESH,
      uncommitted: true,
    });

    await afterOpen(root);
    root.view.explorer()?.host.run(null);

    const refusal = await untilHolds(root.service, () =>
      root.lines.find(
        (line) =>
          (line as { outcome?: { status?: string } }).outcome?.status ===
          "refused",
      ),
    );
    const written = records(root);

    expect((refusal as { outcome: { gaps: unknown[] } }).outcome.gaps).toEqual([
      {
        id: "no-commit",
        line: "the folder has no git commit",
        needs: ["structure"],
      },
    ]);
    expect(written.length).toBeGreaterThan(0);
    const refused = written.at(-1);

    expect(refused.skipped).toEqual([
      { phase: "sense", reason: "preflight found 1 gap" },
    ]);
    expect(refused.phases).toEqual([]);
  });

  it("starts a scan from a second service over the same repository files", async () => {
    const { root } = await open();
    const before = records(root).length;
    const other = root.second();

    other.send("scan.start", { repository: root.repository });
    await other.until(() => (records(root).length > before ? true : undefined));

    expect(records(root).length).toBeGreaterThan(before);
  });
});
