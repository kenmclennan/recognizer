import { describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { timeEndToEnd, untilHolds } from "../app-harness";
import { inProcessAppRoot } from "../in-process-root";
import { digestOf, scanProgram } from "../look-root";

type Root = Awaited<ReturnType<typeof inProcessAppRoot>>;

const EDIT_LIMIT_MS = 10_000;
const SCAN_CEILING_MS = 60_000;
const SOURCE = "api/src/a.ts";

const MANIFESTS = ["package.json", "api/package.json"];

const documentOf = (text: string, hashOf: (path: string) => string | null) => ({
  files: [
    { path: SOURCE, hash: digestOf(text) },
    ...MANIFESTS.map((path) => ({ path, hash: hashOf(path) as string })),
  ],
  modules: [{ id: SOURCE, kind: "module", members: [] }],
  edges: [],
  foreign: [],
});

const hostOf = (root: Root) =>
  untilHolds(root.service, () => root.view.explorer()?.host);

const adopt = async (root: Root) => {
  await root.service.call("changes.take", {
    repository: root.repository,
    window: "w-1",
  });
  await root.service.call("changes.adopt", {
    repository: root.repository,
    window: "w-1",
  });
};

const changedPaths = (host: Awaited<ReturnType<typeof hostOf>>) =>
  host
    .scan()
    .changes.files.map(({ path }) => path)
    .sort();

describe("the Structure row over the in-process service", () => {
  it(
    "goes out of date when a scanned file is edited and current after the next scan",
    async () => {
      const text = { current: "export const a = 1;\n" };
      const rooted: { current: Root | null } = { current: null };
      const root = await inProcessAppRoot({
        files: { [SOURCE]: text.current },
        programs: {
          "recognizer-scan-typescript": (call) =>
            scanProgram(
              documentOf(text.current, (path) =>
                (rooted.current as Root).io.files.hashFile(
                  `${(rooted.current as Root).repository}/${path}`,
                ),
              ),
            )(call),
        },
      });

      rooted.current = root;
      const host = await hostOf(root);

      host.run(null);

      await untilHolds(
        root.service,
        () => (host.running() ? undefined : true),
        SCAN_CEILING_MS,
        "the first scan to finish",
      );
      await adopt(root);
      await untilHolds(
        root.service,
        () => (host.scan().scannedAt > 0 ? true : undefined),
        SCAN_CEILING_MS,
        "the Structure row to carry the scan time",
      );

      expect(changedPaths(host)).toEqual([]);

      const { elapsedMs, limitMs } = await timeEndToEnd(root.service, {
        limitMs: EDIT_LIMIT_MS,
        action: () => {
          text.current = "export const a = 2;\n";
          root.io.files.writeFile(`${root.repository}/${SOURCE}`, text.current);
        },
        until: () => (changedPaths(host).includes(SOURCE) ? true : undefined),
      });

      expect(elapsedMs).toBeLessThan(limitMs);
      expect(changedPaths(host)).toEqual([SOURCE]);

      host.run(null);

      await untilHolds(
        root.service,
        () => (host.running() ? undefined : true),
        SCAN_CEILING_MS,
        "the next scan to finish",
      );
      await adopt(root);

      const current = await timeEndToEnd(root.service, {
        limitMs: EDIT_LIMIT_MS,
        action: () => {},
        until: () => (changedPaths(host).length === 0 ? true : undefined),
      });

      expect(current.elapsedMs).toBeLessThan(current.limitMs);
    },
    scaledTimeout(180_000),
  );
});
