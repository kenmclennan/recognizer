import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const BASELINE_FOLDER = "packages/core/test/architecture";

const EXCLUSIONS_MARKER = "# Permanent exclusions";

export function entryCount(text) {
  const lines = text.split("\n").map((line) => line.trim());
  const marker = lines.indexOf(EXCLUSIONS_MARKER);
  const entries = marker === -1 ? lines : lines.slice(0, marker);

  return entries.filter((line) => line !== "" && !line.startsWith("#")).length;
}

export function grownBaselines(baselines) {
  return baselines.flatMap(({ path, base, head }) => {
    if (base === undefined) {
      return [];
    }

    const before = entryCount(base);
    const after = entryCount(head);

    return after > before
      ? [`${path} grew from ${before} to ${after} entries`]
      : [];
  });
}

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
}

function textAt(ref, path) {
  try {
    return git(["show", `${ref}:${path}`]);
  } catch {
    return undefined;
  }
}

function baselinesAgainst(baseSha) {
  const mergeBase = git(["merge-base", baseSha, "HEAD"]).trim();

  return readdirSync(BASELINE_FOLDER)
    .filter((name) => name.endsWith("-baseline.txt"))
    .sort()
    .map((name) => {
      const path = `${BASELINE_FOLDER}/${name}`;

      return {
        path,
        base: textAt(mergeBase, path),
        head: readFileSync(path, "utf8"),
      };
    });
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const baseSha = process.argv[2];

  if (!baseSha) {
    console.error("usage: architecture-baselines-shrink.mjs <base-sha>");
    process.exit(2);
  }

  const grown = grownBaselines(baselinesAgainst(baseSha));

  for (const line of grown) {
    console.error(line);
  }

  process.exit(grown.length > 0 ? 1 : 0);
}
