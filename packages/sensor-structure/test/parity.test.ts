import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../tools/scripts/pool-scale.mjs";
import { PRINCIPLES } from "../src/principles.js";
import {
  ensureBuilt,
  HAS_UV,
  KINDS,
  REPO,
  scanned,
  sense,
  world,
} from "./helpers.js";

if (!HAS_UV) {
  console.warn("skipping the structural parity test: uv is not installed");
}

describe.skipIf(!HAS_UV)("the structural sensor against core", () => {
  beforeAll(ensureBuilt, scaledTimeout(120_000));

  it(
    "the plugin findings equal core's structure findings on the parity fixture",
    () => {
      const box = world();
      const at = scanned(box);

      const kinds = new Set(at.core.findings.map((finding) => finding.kind));

      for (const kind of KINDS) {
        expect(kinds.has(kind), `core reports no ${kind} finding`).toBe(true);
      }

      const plugin = sense(box, at);

      expect(plugin.status).toBe(0);
      const bare = (findings: Record<string, unknown>[] | undefined) =>
        (findings ?? []).map(
          ({ summary: _, ...rest }: Record<string, unknown>) => rest,
        );
      const sentences = JSON.parse(
        readFileSync(
          join(
            REPO,
            "fixtures/structure/plugin-parity-expected/sentences.json",
          ),
          "utf8",
        ),
      );

      expect(bare(plugin.document?.findings)).toEqual(bare(at.core.findings));
      expect(
        Object.fromEntries(
          (plugin.document?.findings ?? []).map((finding) => [
            finding.id,
            (finding as unknown as { summary: string }).summary,
          ]),
        ),
      ).toEqual(sentences);
      expect(plugin.document?.settings).toEqual({
        ...at.core.settings,
        huge_function_limit: 50,
      });
      expect(plugin.document?.inputs).toEqual(at.core.inputs);
      expect(plugin.document?.sensor.name).toBe("structure");
      expect(plugin.document?.commit).toBe(at.commit);

      const declared = PRINCIPLES.map((entry) => entry.id);

      for (const finding of plugin.document?.findings ?? []) {
        expect(declared).toContain(finding.principle);
      }
    },
    scaledTimeout(120_000),
  );

  const DUPLICATION_OFF = [
    { part: "duplication", reason: "switched off by the duplication setting" },
  ];

  it(
    "the default run carries no unmeasured_parts",
    () => {
      const box = world();
      const plugin = sense(box, scanned(box));

      expect(plugin.status).toBe(0);
      expect(plugin.document).not.toBeNull();
      expect("unmeasured_parts" in (plugin.document ?? {})).toBe(false);
    },
    scaledTimeout(120_000),
  );

  it(
    "a switched-off duplication is listed in the findings file",
    () => {
      const box = world();
      const plugin = sense(box, scanned(box), { duplication: false });

      expect(plugin.status).toBe(0);
      expect(plugin.document?.unmeasured_parts).toEqual(DUPLICATION_OFF);
    },
    scaledTimeout(120_000),
  );

  it(
    "a switched-off duplication is listed on the settled event in reporting mode",
    () => {
      const box = world();
      const plugin = sense(
        box,
        scanned(box),
        { duplication: false },
        null,
        "4",
      );
      const settled = plugin.events.find((one) => one.event === "settled");

      expect(plugin.status).toBe(0);
      expect(settled?.unmeasured_parts).toEqual(DUPLICATION_OFF);
    },
    scaledTimeout(120_000),
  );
});
