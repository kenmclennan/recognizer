import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = fileURLToPath(new URL("../..", import.meta.url));

const PER_FILE_COUNT = /^\S+: (\d+)$/;

const EXCLUSIONS_MARKER = "# Permanent exclusions";

const COMPOSITION_ROOT = "composition-root.ts";

function weight(line) {
  const count = PER_FILE_COUNT.exec(line);

  return count ? Number(count[1]) : 1;
}

function entryLines(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
}

export function entryCount(text) {
  return entryLines(text).reduce((total, line) => total + weight(line), 0);
}

function entryTally(text) {
  const tally = new Map();

  for (const line of entryLines(text)) {
    const count = PER_FILE_COUNT.exec(line);
    const entry = count ? line.slice(0, line.lastIndexOf(":")) : line;

    tally.set(entry, (tally.get(entry) ?? 0) + weight(line));
  }

  return tally;
}

export function addedEntries(base, head) {
  const before = entryTally(base);

  return [...entryTally(head)].flatMap(([entry, count]) =>
    Array.from(
      { length: Math.max(0, count - (before.get(entry) ?? 0)) },
      () => entry,
    ),
  );
}

export function binSources(packages) {
  return packages.flatMap(({ directory, bin }) => {
    const targets = typeof bin === "string" ? [bin] : Object.values(bin ?? {});

    return targets.map((target) =>
      posix.join(
        directory,
        posix
          .normalize(target)
          .replace(/^dist\//, "src/")
          .replace(/\.js$/, ".ts"),
      ),
    );
  });
}

export function compositionRootsBeside(sources) {
  return [
    ...new Set(
      sources.map((source) =>
        posix.join(posix.dirname(source), COMPOSITION_ROOT),
      ),
    ),
  ].sort();
}

function isPermittedExclusion(line, compositionRoots) {
  const bar = line.indexOf("|");

  return (
    bar !== -1 &&
    line.slice(bar + 1).trim() !== "" &&
    compositionRoots.some((root) => line.slice(0, bar) === `${root}:`)
  );
}

function withoutPermittedExclusions(text, compositionRoots) {
  const lines = text.split("\n");
  const marker = lines.findIndex((line) => line.trim() === EXCLUSIONS_MARKER);

  if (marker === -1) {
    return text;
  }

  return lines
    .filter(
      (line, index) =>
        index <= marker || !isPermittedExclusion(line.trim(), compositionRoots),
    )
    .join("\n");
}

export function grownBaselines(baselines, compositionRoots = []) {
  return baselines.flatMap(({ path, base, head: whole }) => {
    if (base === undefined) {
      return [];
    }

    const head = withoutPermittedExclusions(whole, compositionRoots);

    const before = entryCount(base);
    const after = entryCount(head);
    const grown =
      after > before ? [`${path} grew from ${before} to ${after} entries`] : [];
    const added = addedEntries(base, head).map(
      (entry) => `${path} adds an entry absent at the base: ${entry}`,
    );

    return [...grown, ...added];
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

function declaredCompositionRoots() {
  const packages = git(["ls-files", "--", "*package.json", ":!fixtures"])
    .split("\n")
    .filter((path) => path !== "")
    .map((path) => ({
      directory: posix.dirname(path),
      bin: JSON.parse(readFileSync(join(REPOSITORY, path), "utf8")).bin,
    }));

  return compositionRootsBeside(
    binSources(packages).filter((source) =>
      existsSync(join(REPOSITORY, source)),
    ),
  );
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

  const grown = grownBaselines(
    baselinesAgainst(baseSha),
    declaredCompositionRoots(),
  );

  for (const line of grown) {
    console.error(line);
  }

  process.exit(grown.length > 0 ? 1 : 0);
}
