import { beforeAll, describe, expect, it } from "vitest";
import { scaledTimeout } from "../../../../tools/scripts/pool-scale.mjs";
import { webkit } from "../../src/look-page";
import {
  eachGroup,
  type Facts,
  GROUPS_ANALYSIS,
  scanPanelFacts,
} from "../scan-panel-look-root-support";

describe.skipIf(webkit === undefined)("the Scan panel", () => {
  let f = null as unknown as Facts;

  beforeAll(async () => {
    f = (await scanPanelFacts([...eachGroup(GROUPS_ANALYSIS)])).facts;
  }, scaledTimeout(900000));

  it("names the rule kinds core published in the unknown-language sentence, and core's three before any read or after a failed one", () => {
    const sentence =
      "so their test-file, supertype and private-import findings are unknown, not clean.";

    expect(f.unknownKinds.read).toContain(sentence);
    expect(f.unknownKinds.failed).toContain(sentence);
  });

  it("names a partly checked language in the Structural analysis detail and nowhere else", () => {
    const sentence =
      "Python is not checked for supertype links, so those findings are unknown, not clean.";

    expect(f.partlyChecked.published.row).toContain(sentence);
    expect(f.partlyChecked.published.summary).not.toContain(sentence);
    expect(f.partlyChecked.unset.row ?? "").not.toContain(sentence);
    expect(f.partlyChecked.failed.row ?? "").not.toContain(sentence);
  });

  it("re-asks the plan when the published revision key changes and not otherwise", () => {
    expect(f.revisionAsks.first).toBeGreaterThan(0);
    expect(f.revisionAsks.unchanged).toBe(f.revisionAsks.first);
    expect(f.revisionAsks.changed).toBeGreaterThan(f.revisionAsks.first);
  });
});
