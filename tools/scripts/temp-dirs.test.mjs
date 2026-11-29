import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { makeSocketDir, makeTempDir } from "./temp-dirs.mjs";

const module = fileURLToPath(new URL("./temp-dirs.mjs", import.meta.url));

describe("makeTempDir", () => {
  it("removes made folders at process exit", () => {
    const tmp = makeTempDir("temp-dirs-exit-");
    const result = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { makeTempDir } from ${JSON.stringify(module)}; console.log(makeTempDir("exit-made-"));`,
      ],
      { encoding: "utf8", env: { ...process.env, TMPDIR: tmp } },
    );
    const made = result.stdout.trim();

    expect(made).toContain("exit-made-");
    expect(existsSync(made)).toBe(false);
  });
});

describe("makeSocketDir", () => {
  it("keeps a socket path under the 100-byte limit when TMPDIR is long", () => {
    const long = join(makeTempDir("temp-dirs-long-"), "x".repeat(110));

    mkdirSync(long);

    const result = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { makeSocketDir } from ${JSON.stringify(module)}; console.log(makeSocketDir("sock-"));`,
      ],
      { encoding: "utf8", env: { ...process.env, TMPDIR: long } },
    );
    const made = result.stdout.trim();

    expect(Buffer.byteLength(join(made, "s.sock"))).toBeLessThanOrEqual(100);
    expect(existsSync(made)).toBe(false);
  });

  it("uses the ordinary temp folder when it is short enough", () => {
    expect(makeSocketDir("sock-")).toContain("sock-");
  });
});
