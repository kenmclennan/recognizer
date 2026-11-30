import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeTempDir } from "../../../tools/scripts/temp-dirs.mjs";
import {
  cacheFolderOf,
  ensureCacheIgnore,
} from "../src/adapters/filesystem/cache-ignore.js";
import { nodeIo } from "../src/cli.js";
import { FakeIo } from "./support/fake-io.js";

function root(): string {
  return makeTempDir("recognizer-cache-ignore-");
}

describe("cacheFolderOf", () => {
  it("returns the cache folder for a path under it", () => {
    expect(cacheFolderOf("/r/.recognizer/cache/log/x.json")).toBe(
      "/r/.recognizer/cache",
    );
  });

  it("returns null for a path outside the cache", () => {
    expect(cacheFolderOf("/r/.recognizer/policy.yaml")).toBeNull();
    expect(cacheFolderOf("/r/cache/x")).toBeNull();
  });
});

describe("ensureCacheIgnore", () => {
  it("a path under the cache leaves the cache gitignore", () => {
    const base = root();
    const target = join(base, ".recognizer/cache/findings/x.json");

    ensureCacheIgnore(nodeIo(), target);

    expect(
      readFileSync(join(base, ".recognizer/cache/.gitignore"), "utf8"),
    ).toBe("*\n");
  });

  it("a path outside the cache creates no cache folder", () => {
    const base = root();

    ensureCacheIgnore(nodeIo(), join(base, ".recognizer/policy.yaml"));

    expect(existsSync(join(base, ".recognizer/cache"))).toBe(false);
  });

  it("an existing cache gitignore is left alone", () => {
    const base = root();
    const folder = join(base, ".recognizer/cache");

    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, ".gitignore"), "custom\n");
    ensureCacheIgnore(nodeIo(), join(folder, "x.json"));

    expect(readFileSync(join(folder, ".gitignore"), "utf8")).toBe("custom\n");
  });

  it("git status shows nothing under the cache after a cache write", () => {
    const base = root();
    const target = join(base, ".recognizer/cache/findings/x.json");

    expect(spawnSync("git", ["init", "-q"], { cwd: base }).status).toBe(0);

    ensureCacheIgnore(nodeIo(), target);
    nodeIo().writeFile(target, "{}");

    expect(existsSync(target)).toBe(true);

    const status = spawnSync("git", ["status", "--porcelain", "-uall"], {
      cwd: base,
      encoding: "utf8",
    });

    expect(status.status).toBe(0);
    expect(status.stdout).not.toContain(".recognizer/cache");
  });

  it("works through a fake Io and leaves the real disk alone", () => {
    const io = new FakeIo();

    ensureCacheIgnore(io, "/r/.recognizer/cache/x.json");

    expect(io.readFile("/r/.recognizer/cache/.gitignore")).toBe("*\n");
    expect(existsSync("/r/.recognizer")).toBe(false);
  });
});

describe("the real Io", () => {
  it("no longer creates the cache gitignore", () => {
    const base = root();
    const target = join(base, ".recognizer/cache/findings/x.json");

    nodeIo().writeFile(target, "{}");

    expect(existsSync(target)).toBe(true);
    expect(existsSync(join(base, ".recognizer/cache/.gitignore"))).toBe(false);
  });
});
