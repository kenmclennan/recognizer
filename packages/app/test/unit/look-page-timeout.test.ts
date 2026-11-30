import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../../tools/scripts/temp-dirs.mjs";
import { lookRun, webkit } from "../../src/look-page";

describe.skipIf(webkit === undefined)("a look run that never finishes", () => {
  it("a timed-out page names what it was waiting for", async () => {
    const dir = makeTempDir("look-timeout-");
    const file = join(dir, "page.html");

    writeFileSync(
      file,
      `<!doctype html><html><body><div id="out"></div><script>window.__lookWaiting = () => ["waiting for the Scan button"];</script></body></html>`,
    );

    const run = await lookRun(file, { timeoutMs: 1500 });

    expect(run.error).toContain("waiting for the Scan button");
  }, 30000);
});
