import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

export type ShortNameReport = {
  counts: Record<string, number>;
  unlisted: string[];
  over: string[];
  stale: string[];
};

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      return entry.name === "node_modules" ? [] : filesUnder(path);
    }

    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

function escaped(name: string): string {
  return name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function countShortNames(text: string, names: string[]): number {
  return names.reduce((total, name) => {
    const literal = new RegExp(`(["'\`])${escaped(name)}\\1`, "g");

    return total + [...text.matchAll(literal)].length;
  }, 0);
}

export function readBaseline(path: string): Record<string, number> {
  if (!existsSync(path)) {
    return {};
  }

  return Object.fromEntries(
    readFileSync(path, "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("#"))
      .map((line) => {
        const at = line.lastIndexOf(":");

        return [line.slice(0, at).trim(), Number(line.slice(at + 1).trim())];
      }),
  );
}

export function checkShortNames(options: {
  repositoryRoot: string;
  sourceDirectory: string;
  names: string[];
  baseline: Record<string, number>;
}): ShortNameReport {
  const counts: Record<string, number> = {};

  for (const file of filesUnder(
    join(options.repositoryRoot, options.sourceDirectory),
  ).sort()) {
    const count = countShortNames(readFileSync(file, "utf8"), options.names);

    if (count > 0) {
      counts[relative(options.repositoryRoot, file)] = count;
    }
  }

  const found = Object.keys(counts);
  const listed = Object.keys(options.baseline);

  return {
    counts,
    unlisted: found.filter((path) => !listed.includes(path)),
    over: found.filter(
      (path) =>
        listed.includes(path) &&
        (counts[path] ?? 0) > (options.baseline[path] ?? 0),
    ),
    stale: listed.filter(
      (path) =>
        counts[path] === undefined ||
        counts[path] < (options.baseline[path] ?? 0),
    ),
  };
}
