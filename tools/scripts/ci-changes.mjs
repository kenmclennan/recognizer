import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

export const PLUGIN_SHARED = [
  "tools/scripts/build-plugin.mjs",
  "tools/scripts/verify-plugin.mjs",
  "tools/scripts/units.mjs",
  "tools/packaging/",
  "schema/",
  "package-lock.json",
  ".github/workflows/check.yml",
];

export const TOOLCHAIN_INPUTS = [
  "packages/core/",
  "packages/cli/",
  "tools/scripts/build-toolchain.mjs",
  "tools/scripts/verify-toolchain.mjs",
  "tools/scripts/toolchain-closure.mjs",
  "THIRD-PARTY-NOTICES.md",
  "LICENSE",
  "package.json",
  "package-lock.json",
  ".github/workflows/check.yml",
];

export const RUST_INPUTS = [
  "packages/app/src-tauri/",
  "packages/scanners/rust/",
  "fixtures/rust/",
  "packages/app/scripts/check-rust.mjs",
  "tools/scripts/assert-clean-tmpdir.mjs",
  ".github/workflows/app.yml",
];

export const HOSTED_RUNNER = "ubuntu-latest";

export const MACOS_RUNNER = ["self-hosted", "macOS", "ARM64"];

export function runnerFor(entry) {
  return entry.runtime === "node" ? HOSTED_RUNNER : MACOS_RUNNER;
}

function touches(files, prefixes) {
  return files.some((file) =>
    prefixes.some((prefix) =>
      prefix.endsWith("/") ? file.startsWith(prefix) : file === prefix,
    ),
  );
}

function split(entries) {
  return {
    node_units: entries
      .filter((entry) => runnerFor(entry) === HOSTED_RUNNER)
      .map((entry) => entry.unit),
    macos_units: entries
      .filter((entry) => runnerFor(entry) !== HOSTED_RUNNER)
      .map((entry) => entry.unit),
  };
}

export function decide(event, files, units) {
  if (event !== "pull_request") {
    return {
      ...split(units),
      toolchain: true,
      rust: true,
    };
  }

  const everything = touches(files, PLUGIN_SHARED);

  return {
    ...split(
      units.filter(
        (entry) =>
          everything ||
          touches(
            files,
            [entry.folder, ...(entry.inputs ?? [])].map(
              (folder) => `${folder}/`,
            ),
          ),
      ),
    ),
    toolchain: touches(files, TOOLCHAIN_INPUTS),
    rust: touches(files, RUST_INPUTS),
  };
}

export function render({ node_units, macos_units, toolchain, rust }) {
  return `node_units=${JSON.stringify(node_units)}\nmacos_units=${JSON.stringify(macos_units)}\ntoolchain=${toolchain}\nrust=${rust}\n`;
}

export function renderRunner(entry) {
  return `runs-on=${JSON.stringify(runnerFor(entry))}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [event, base, head] = process.argv.slice(2);
  const units = JSON.parse(
    readFileSync(`${ROOT}tools/packaging/units.json`, "utf8"),
  ).units;

  if (event === "runner") {
    const entry = units.find((one) => one.unit === base);

    if (entry === undefined) {
      throw new Error(`no unit named ${base} in tools/packaging/units.json`);
    }

    process.stdout.write(renderRunner(entry));
    process.exit(0);
  }

  let files = [];

  if (event === "pull_request") {
    const result = spawnSync(
      "git",
      ["diff", "--name-only", `${base}...${head}`],
      { cwd: ROOT, encoding: "utf8" },
    );

    if (result.status !== 0) {
      throw new Error(`git diff failed: ${result.stderr}`);
    }

    files = result.stdout.split("\n").filter((line) => line !== "");
  }

  process.stdout.write(render(decide(event, files, units)));
}
