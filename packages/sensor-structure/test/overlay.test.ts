import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateOverlay } from "recognizer";
import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../tools/scripts/pool-scale.mjs";
import { overlayMetrics } from "../src/manifest.js";
import { ensureBuilt, HAS_UV, REPO, scanned, sense, world } from "./helpers.js";

const EXPECTED = join(REPO, "fixtures/structure/plugin-parity-expected");

interface Expected {
  modules: Record<string, Record<string, number>>;
  folders: Record<string, Record<string, number>>;
}

function expected(): Expected {
  return JSON.parse(
    readFileSync(join(EXPECTED, "modules-and-folders.json"), "utf8"),
  );
}

const ALL_FOLDER = [
  "folder_modules",
  "folder_afferent",
  "folder_efferent",
  "folder_instability",
  "folder_exported_members",
  "folder_abstract_members",
  "folder_abstractness",
  "folder_distance",
];

describe.skipIf(!HAS_UV)("the structural sensor's overlay", () => {
  beforeAll(ensureBuilt, scaledTimeout(120_000));

  it(
    "the three structure metrics equal core's structure overlay",
    () => {
      const box = world();
      const at = scanned(box);
      const plugin = sense(box, at);
      const core = at.coreOverlay;

      expect(plugin.status, plugin.stderr).toBe(0);
      expect(plugin.overlay).not.toBeNull();
      expect(
        existsSync(
          join(at.repository, ".recognizer/cache/overlays/structure.json"),
        ),
      ).toBe(true);
      expect(
        existsSync(
          join(at.repository, ".recognizer/cache/overlays/structural.json"),
        ),
      ).toBe(false);

      for (const metric of ["complexity", "function_length", "duplication"]) {
        expect(plugin.overlay?.values[metric]).toEqual(core.values[metric]);
      }

      expect(plugin.overlay?.producer.name).toBe("structure");
      for (const [module, hash] of Object.entries(core.inputs)) {
        expect(plugin.overlay?.inputs[module], module).toBe(hash);
      }
    },
    scaledTimeout(120_000),
  );

  it(
    "module metrics equal the hand-derived values",
    () => {
      const box = world();
      const plugin = sense(box, scanned(box));

      expect(plugin.status, plugin.stderr).toBe(0);

      const values = plugin.overlay?.values ?? {};
      const { modules } = expected();

      for (const id of Object.keys(modules)) {
        expect(
          values.afferent?.[id],
          `${id} is missing from the overlay`,
        ).toBeDefined();
      }

      for (const [id, want] of Object.entries(modules)) {
        for (const metric of [
          "afferent",
          "efferent",
          "instability",
          "abstractness",
        ]) {
          expect(values[metric]?.[id], `${metric} of ${id}`).toBe(want[metric]);
        }
      }

      expect(values.instability?.["src/orphan.ts"]).toBeUndefined();
      expect(values.afferent?.["src/orphan.ts"]).toBe(0);
    },
    scaledTimeout(120_000),
  );

  it(
    "folder metrics equal the hand-derived values",
    () => {
      const box = world();
      const plugin = sense(box, scanned(box));

      expect(plugin.status, plugin.stderr).toBe(0);

      const values = plugin.overlay?.values ?? {};
      const { folders } = expected();

      for (const id of Object.keys(folders)) {
        expect(
          values.folder_modules?.[id],
          `${id} is missing from the overlay`,
        ).toBeDefined();
      }

      for (const [id, want] of Object.entries(folders)) {
        for (const metric of ALL_FOLDER) {
          expect(values[metric]?.[id], `${metric} of ${id}`).toBe(want[metric]);
        }
      }

      expect(values.folder_instability?.["src/loop"]).toBeUndefined();
    },
    scaledTimeout(120_000),
  );

  it(
    "every folder value sits under a folder-granularity declaration",
    () => {
      const box = world();
      const at = scanned(box);
      const plugin = sense(box, at);
      const declared = overlayMetrics();
      const named = Object.keys(plugin.overlay?.values ?? {}).filter((name) =>
        name.startsWith("folder_"),
      );

      expect(plugin.status, plugin.stderr).toBe(0);
      expect(named.length).toBeGreaterThan(0);

      for (const name of named) {
        expect(
          declared.find((metric) => metric.name === name)?.granularity,
        ).toBe("folder");
      }

      expect(() =>
        validateOverlay(plugin.overlay, {
          commit: at.commit,
          modified: false,
          metrics: declared,
        }),
      ).not.toThrow();
    },
    scaledTimeout(120_000),
  );

  it(
    "the overlay validates",
    () => {
      const box = world();
      const at = scanned(box);
      const plugin = sense(box, at);

      expect(plugin.status, plugin.stderr).toBe(0);

      expect(() =>
        validateOverlay(plugin.overlay, {
          commit: at.commit,
          modified: false,
          metrics: overlayMetrics(),
        }),
      ).not.toThrow();
    },
    scaledTimeout(120_000),
  );

  it(
    "reporting mode sends the overlay and writes no file",
    () => {
      const box = world();
      const at = scanned(box);
      const plugin = sense(box, at, null, null, "4");

      expect(plugin.status, plugin.stderr).toBe(0);
      expect(plugin.document).toBeNull();
      expect(plugin.overlay).toBeNull();

      const result = plugin.events.find((event) => event.event === "result");
      const settled = plugin.events.find((event) => event.event === "settled");

      expect(result?.findings?.length).toBeGreaterThan(0);
      expect(Object.keys(result?.overlay ?? {})).toHaveLength(15);
      expect(settled).toMatchObject({ modified: false });
      expect(Object.keys(settled?.inputs ?? {}).length).toBeGreaterThan(0);
    },
    scaledTimeout(120_000),
  );

  it(
    "file mode writes both files",
    () => {
      const box = world();
      const at = scanned(box);
      const file = sense(box, at);
      const reporting = sense(box, at, null, null, "4");
      const result = reporting.events.find((event) => event.event === "result");

      expect(file.status, file.stderr).toBe(0);
      expect(reporting.status, reporting.stderr).toBe(0);
      expect(file.document).not.toBeNull();
      expect(file.overlay).not.toBeNull();
      expect(file.overlay?.values).toEqual(result?.overlay);
    },
    scaledTimeout(120_000),
  );
});
