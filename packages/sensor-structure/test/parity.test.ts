import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../tools/scripts/pool-scale.mjs";
import {
  ensureBuilt,
  HAS_UV,
  KINDS,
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
      expect(plugin.document?.findings).toEqual(at.core.findings);
      expect(plugin.document?.settings).toEqual({
        ...at.core.settings,
        huge_function_limit: 50,
      });
      expect(plugin.document?.inputs).toEqual(at.core.inputs);
      expect(plugin.document?.sensor.name).toBe("structural");
      expect(plugin.document?.commit).toBe(at.commit);
    },
    scaledTimeout(120_000),
  );
});
