import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = fileURLToPath(new URL("../..", import.meta.url));

const EXCLUSIONS_MARKER = "# Permanent exclusions";

const PER_FILE_COUNT = /^\S+: (\d+)$/;

function weight(line) {
  const count = PER_FILE_COUNT.exec(line);

  return count ? Number(count[1]) : 1;
}

export function entryCount(text) {
  const lines = text.split("\n").map((line) => line.trim());
  const marker = lines.indexOf(EXCLUSIONS_MARKER);
  const entries = marker === -1 ? lines : lines.slice(0, marker);

  return entries
    .filter((line) => line !== "" && !line.startsWith("#"))
    .reduce((total, line) => total + weight(line), 0);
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
    cwd: REPOSITORY,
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

export function baselinePaths() {
  return git(["ls-files", "--", "*-baseline.txt", ":!fixtures"])
    .split("\n")
    .filter((path) => path !== "")
    .sort();
}

function baselinesAgainst(baseSha) {
  const mergeBase = git(["merge-base", baseSha, "HEAD"]).trim();

  return baselinePaths().map((path) => ({
    path,
    base: textAt(mergeBase, path),
    head: readFileSync(join(REPOSITORY, path), "utf8"),
  }));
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
