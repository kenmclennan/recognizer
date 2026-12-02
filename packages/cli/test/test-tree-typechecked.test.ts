import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "../../..");

interface Tsconfig {
  extends?: string;
  include?: string[];
  exclude?: string[];
  compilerOptions?: { noEmit?: boolean; incremental?: boolean };
}

interface PackageJson {
  scripts: { pretest?: string };
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(join(ROOT, path), "utf8")) as T;
}

function pretestParts(path: string): string[] {
  const pretest = readJson<PackageJson>(path).scripts.pretest ?? "";

  return pretest.split("&&").map((part) => part.trim());
}

test("core's test tsconfig includes the test tree and excludes no test file", () => {
  const config = readJson<Tsconfig>("packages/core/tsconfig.test.json");

  expect(config.include).toContain("test");

  for (const entry of config.exclude ?? []) {
    expect(entry).not.toMatch(/\.test\.ts$/);
    expect(entry).not.toBe("test");
    expect(entry).not.toBe("test/**");
  }
});

test("the CLI's test tsconfig includes the test tree and emits nothing", () => {
  const config = readJson<Tsconfig>("packages/cli/tsconfig.test.json");

  expect(config.extends).toBe("./tsconfig.json");
  expect(config.include).toContain("src");
  expect(config.include).toContain("test");
  expect(config.compilerOptions?.noEmit).toBe(true);
  expect(config.compilerOptions?.incremental).toBe(false);
});

test("core and the CLI type-check their test tree before their tests run", () => {
  const core = pretestParts("packages/core/package.json");
  const cli = pretestParts("packages/cli/package.json");

  expect(core).toContain("tsc -p tsconfig.test.json");
  expect(cli).toContain("tsc -p tsconfig.test.json");
  expect(cli.indexOf("tsc -p tsconfig.test.json")).toBeGreaterThan(
    cli.indexOf("npm run build"),
  );
  expect(cli.indexOf("npm run build")).toBeGreaterThanOrEqual(0);
});

const PLUGIN_PACKAGES = [
  "packages/scanners/typescript",
  "packages/describers/claude",
  "packages/sensor-structure",
];

test("the scanner, describer and structure sensor test tsconfigs include the test tree and emit nothing", () => {
  for (const pkg of PLUGIN_PACKAGES) {
    const config = readJson<Tsconfig>(`${pkg}/tsconfig.test.json`);

    expect(config.extends).toBe("./tsconfig.json");
    expect(config.include).toContain("src");
    expect(config.include).toContain("test");
    expect(config.compilerOptions?.noEmit).toBe(true);
    expect(config.compilerOptions?.incremental).toBe(false);
  }
});

test("the scanner, describer and structure sensor type-check their test tree after their own build", () => {
  for (const pkg of PLUGIN_PACKAGES) {
    const parts = pretestParts(`${pkg}/package.json`);

    expect(parts).toContain("npm run build");
    expect(parts.indexOf("tsc -p tsconfig.test.json")).toBeGreaterThan(
      parts.indexOf("npm run build"),
    );
  }
});
