import { existsSync } from "node:fs";
import { join } from "node:path";

export const REQUIRED_BUILDS = [
  "packages/core/dist/src/index.js",
  "packages/cli/dist/bin.js",
  "packages/scanners/typescript/dist/bin.js",
  "packages/describers/claude/dist/bin.js",
  "packages/sensor-structure/dist/bin.js",
];

export function missingBuilds(root, exists = existsSync) {
  return REQUIRED_BUILDS.filter((path) => !exists(join(root, path)));
}

export async function ensureBuilt(root, build) {
  const missing = missingBuilds(root);

  if (missing.length > 0) {
    await build();
  }

  return missing;
}

export const APP_REQUIRED_BUILDS = [
  "packages/core/dist/src/index.js",
  "packages/cli/dist/bin.js",
  "packages/scanners/typescript/dist/bin.js",
];

export const APP_BUILD_COMMAND =
  "npm run build -w recognizer && npm run build -w recognizer-scan-typescript";

export function requireBuilt(
  root,
  paths = APP_REQUIRED_BUILDS,
  command = APP_BUILD_COMMAND,
  exists = existsSync,
) {
  const missing = paths.filter((path) => !exists(join(root, path)));

  if (missing.length > 0) {
    throw new Error(
      `missing build output: ${missing.join(", ")}. Run \`${command}\` at the repository root first.`,
    );
  }
}
