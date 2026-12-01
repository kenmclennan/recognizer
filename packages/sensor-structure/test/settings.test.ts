import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../tools/scripts/pool-scale.mjs";
import { ensureBuilt, HAS_UV, scanned, sense, world } from "./helpers.js";

const LONG_FIVE =
  "sensors:\n  structure:\n    warnings:\n      long_function:\n        limit: 5\n";

const EVERY_KEY = `sensors:
  structure:
    duplication:
      threshold: 0.9
      min_lines: 5
      pair_min_lines: 7
      min_nodes: 25
    warnings:
      cycle: false
      unused_exports: true
      long_function:
        limit: 5
      complexity:
        limit: 5
      orphan:
        entry_points:
          - src/orphan.ts
`;

const EVERY_MAPPING = {
  duplication: {
    threshold: 0.9,
    min_lines: 5,
    pair_min_lines: 7,
    min_nodes: 25,
  },
  warnings: {
    cycle: false,
    unused_exports: true,
    long_function: { limit: 5 },
    complexity: { limit: 5 },
    orphan: { entry_points: ["src/orphan.ts"] },
  },
};

function bare(
  findings: { id: string; kind: string; summary?: string }[] | undefined,
) {
  return (findings ?? []).map(({ summary: _, ...rest }) => rest);
}

function allIds(document: { findings: { id: string }[] } | null) {
  return (document?.findings ?? []).map((finding) => finding.id);
}

function ids(document: { findings: { id: string; kind: string }[] } | null) {
  return (document?.findings ?? [])
    .filter((finding) => finding.kind === "long_function")
    .map((finding) => finding.id);
}

describe.skipIf(!HAS_UV)("the structural sensor's settings", () => {
  beforeAll(ensureBuilt, scaledTimeout(120_000));

  it(
    "warnings.long_function.limit moves long_function findings like core's limit",
    () => {
      const box = world();
      const plain = scanned(box);
      const tight = scanned(box, LONG_FIVE, "long-function-5");
      const plugin = sense(box, plain, {
        warnings: { long_function: { limit: 5 } },
      });

      expect(plugin.status).toBe(0);
      expect(ids(tight.core)).not.toEqual(ids(plain.core));
      expect(ids(plugin.document)).toEqual(ids(tight.core));
      expect(plugin.document?.settings.long_function_limit).toBe(5);
    },
    scaledTimeout(180_000),
  );

  it(
    "huge_function_limit is echoed and changes no finding",
    () => {
      const box = world();
      const at = scanned(box);
      const plugin = sense(box, at, { huge_function_limit: 80 });

      expect(plugin.status).toBe(0);
      expect(plugin.document?.settings.huge_function_limit).toBe(80);
      expect(bare(plugin.document?.findings)).toEqual(bare(at.core.findings));
    },
    scaledTimeout(120_000),
  );

  it(
    "both limits set together apply each",
    () => {
      const box = world();
      const tight = scanned(box, LONG_FIVE, "long-function-5");
      const plugin = sense(box, tight, {
        warnings: { long_function: { limit: 5 } },
        huge_function_limit: 80,
      });

      expect(plugin.status).toBe(0);
      expect(plugin.document?.settings).toMatchObject({
        long_function_limit: 5,
        huge_function_limit: 80,
      });
      expect(bare(plugin.document?.findings)).toEqual(
        bare(tight.core.findings),
      );
    },
    scaledTimeout(120_000),
  );

  it(
    "huge below long exits 2",
    () => {
      const box = world();
      const at = scanned(box);
      const plugin = sense(box, at, { huge_function_limit: 10 });

      expect(plugin.status).toBe(2);
      expect(plugin.stderr).toContain("huge_function_limit 10");
      expect(plugin.document).toBeNull();
    },
    scaledTimeout(120_000),
  );

  it(
    "an unknown key exits 2",
    () => {
      const box = world();
      const at = scanned(box);
      const plugin = sense(box, at, { bogus: 1 });

      expect(plugin.status).toBe(2);
      expect(plugin.stderr).toContain("unknown setting bogus");
      expect(plugin.document).toBeNull();
    },
    scaledTimeout(120_000),
  );

  it(
    "every key set at once gives core's findings",
    () => {
      const box = world();
      const plain = scanned(box);
      const tight = scanned(box, EVERY_KEY, "every-key");
      const plugin = sense(box, tight, EVERY_MAPPING);

      expect(allIds(tight.core)).not.toEqual(allIds(plain.core));
      expect(plugin.status, plugin.stderr).toBe(0);
      expect(bare(plugin.document?.findings)).toEqual(
        bare(tight.core.findings),
      );
      expect(plugin.document?.settings).toEqual({
        ...tight.core.settings,
        huge_function_limit: 50,
      });
    },
    scaledTimeout(180_000),
  );

  it(
    "duplication false switches the duplication check off",
    () => {
      const box = world();
      const at = scanned(box);

      expect(
        at.core.findings.some((finding) => finding.kind === "duplication"),
      ).toBe(true);

      const plugin = sense(box, at, { duplication: false });

      expect(plugin.status, plugin.stderr).toBe(0);
      expect(
        plugin.document?.findings.some(
          (finding) => finding.kind === "duplication",
        ),
      ).toBe(false);
    },
    scaledTimeout(120_000),
  );

  it(
    "a bad value exits 2",
    () => {
      const box = world();
      const at = scanned(box);
      const plugin = sense(box, at, {
        warnings: { long_function: { limit: 0 } },
      });

      expect(plugin.status).toBe(2);
      expect(plugin.stderr).toContain("warnings.long_function.limit");
      expect(plugin.document).toBeNull();
    },
    scaledTimeout(120_000),
  );

  it(
    "a mapping with valid and unknown keys exits 2 naming only the unknown key",
    () => {
      const box = world();
      const at = scanned(box);
      const plugin = sense(box, at, { warnings: { cycle: false }, bogus: 1 });

      expect(plugin.status).toBe(2);
      expect(plugin.stderr).toContain("unknown setting bogus");
      expect(plugin.stderr).not.toContain("cycle");
      expect(plugin.document).toBeNull();
    },
    scaledTimeout(120_000),
  );
});
