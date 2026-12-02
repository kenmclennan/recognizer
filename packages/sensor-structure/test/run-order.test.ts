import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import config from "./vitest.config.js";

const here = dirname(fileURLToPath(import.meta.url));
const SELF = "run-order.test.ts";
const REBUILDS = "tools/scripts/build-plugin.mjs";

interface Project {
  test?: {
    name?: string;
    include?: string[];
    exclude?: string[];
    sequence?: { groupOrder?: number };
  };
}

function project(name: string): Project {
  const projects = (config.test?.projects ?? []) as Project[];
  const found = projects.find((candidate) => candidate.test?.name === name);

  expect(found, `the ${name} project`).toBeDefined();

  return found ?? {};
}

function filesThatRebuild(): string[] {
  return readdirSync(here)
    .filter((name) => name.endsWith(".test.ts") && name !== SELF)
    .filter((name) => readFileSync(join(here, name), "utf8").includes(REBUILDS))
    .map((name) => `test/${name}`)
    .sort();
}

describe("the test run's order", () => {
  it("runs every file that rebuilds the shared dist after every other file", () => {
    const rebuilding = filesThatRebuild();

    expect(rebuilding).toEqual(["test/archive.test.ts"]);

    const sensor = project("sensor");
    const archive = project("archive");

    expect(archive.test?.include).toEqual(rebuilding);
    expect(archive.test?.sequence?.groupOrder ?? 0).toBeGreaterThan(
      sensor.test?.sequence?.groupOrder ?? 0,
    );

    for (const file of rebuilding) {
      expect(sensor.test?.exclude).toContain(file);
    }
  });
});
