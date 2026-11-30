import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";

export type ExceptionCategory = "pure-domain" | "adapter-contract";

export type Exception = {
  path: string;
  category: ExceptionCategory;
  reason: string;
};

export type WiringReport = {
  flagged: string[];
  excepted: string[];
  unlisted: string[];
  stale: string[];
  timedAndWired: string[];
};

const WIRING_MODULES = [
  "-container",
  "configuration-composition",
  "fresh-ports",
  "scan-wire",
  "scan-main",
  "serve/service",
];

const IMPORT_PATH = /(?:from|import\(|mock\()\s*["']([^"']+)["']/g;
const ADAPTER_CONSTRUCTION = /new ([A-Z][A-Za-z]*Adapter)\(/g;
const TIMING_CALL = /\btimeEndToEnd\(/;
const MANIFEST_VALIDATORS =
  /import\s*\{[^}]*\bdocumentValidators\b[^}]*\}\s*from\s*["'][^"']*manifest-ports(?:\.js)?["']/;
const SANCTIONED_SUPPORT = /(^|\/)(roots|support\/[^"']*)$/;

function kebab(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

export function wiringOf(text: string): Set<string> {
  const wired = new Set<string>();

  for (const match of text.matchAll(ADAPTER_CONSTRUCTION)) {
    wired.add(kebab(match[1] ?? ""));
  }

  if (MANIFEST_VALIDATORS.test(text)) {
    wired.add("manifest-ports");
  }

  for (const match of text.matchAll(IMPORT_PATH)) {
    const path = (match[1] ?? "").replace(/\.js$/, "");

    if (!path.startsWith(".")) {
      continue;
    }

    if (path.includes("src/adapters/")) {
      wired.add(basename(path));
    }

    if (WIRING_MODULES.some((module) => path.endsWith(module))) {
      wired.add(`wiring:${basename(path)}`);
    }
  }

  return wired;
}

export function wiredByHand(text: string): boolean {
  return wiringOf(text).size > 0;
}

function helperImports(
  repositoryRoot: string,
  testDirectory: string,
  file: string,
  text: string,
): string[] {
  const found: string[] = [];

  for (const match of text.matchAll(IMPORT_PATH)) {
    const raw = (match[1] ?? "").replace(/\.js$/, "");

    if (!raw.startsWith(".")) {
      continue;
    }

    const target = join(dirname(file), raw);

    if (
      !target.startsWith(`${testDirectory}/`) ||
      SANCTIONED_SUPPORT.test(raw) ||
      SANCTIONED_SUPPORT.test(target.slice(testDirectory.length + 1))
    ) {
      continue;
    }

    const candidate = `${target}.ts`;

    if (
      !candidate.endsWith(".test.ts") &&
      existsSync(join(repositoryRoot, candidate))
    ) {
      found.push(candidate);
    }
  }

  return found;
}

export function wiringThroughHelpers(
  repositoryRoot: string,
  testDirectory: string,
  file: string,
): Set<string> {
  const wired = new Set<string>();
  const seen = new Set<string>();
  const queue = [file];

  while (queue.length > 0) {
    const current = queue.pop() as string;

    if (seen.has(current)) {
      continue;
    }

    seen.add(current);

    const text = readFileSync(join(repositoryRoot, current), "utf8");

    for (const item of wiringOf(text)) {
      wired.add(item);
    }

    queue.push(...helperImports(repositoryRoot, testDirectory, current, text));
  }

  return wired;
}

export function callsTimingHelper(text: string): boolean {
  return TIMING_CALL.test(text);
}

function testFilesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      return entry.name === "node_modules" ? [] : testFilesUnder(path);
    }

    return entry.name.endsWith(".test.ts") ? [path] : [];
  });
}

export function listTestFiles(
  repositoryRoot: string,
  testDirectory: string,
): string[] {
  const tracked = (() => {
    try {
      return execFileSync(
        "git",
        [
          "ls-files",
          "--cached",
          "--others",
          "--exclude-standard",
          "--",
          testDirectory,
        ],
        {
          cwd: repositoryRoot,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        },
      )
        .split("\n")
        .filter((line) => line.endsWith(".test.ts"));
    } catch {
      return null;
    }
  })();

  const files =
    tracked === null || tracked.length === 0
      ? testFilesUnder(join(repositoryRoot, testDirectory)).map((file) =>
          relative(repositoryRoot, file),
        )
      : tracked;

  return files.filter((file) => existsSync(join(repositoryRoot, file))).sort();
}

export function adapterStems(adaptersDirectory: string): Set<string> {
  if (!existsSync(adaptersDirectory)) {
    return new Set();
  }

  return new Set(
    readdirSync(adaptersDirectory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) =>
        readdirSync(join(adaptersDirectory, entry.name))
          .filter((name) => name.endsWith(".ts"))
          .map((name) => name.replace(/\.ts$/, "")),
      ),
  );
}

const CONTRACT_FOLDERS = /(^|\/)(adapter-contract|end-to-end)\//;

export function adapterContractReason(
  file: string,
  stems: Set<string>,
  wired: Set<string>,
): string | null {
  const stem = basename(file).replace(/\.test\.ts$/, "");

  for (const known of stems) {
    if (
      (stem === known || stem.startsWith(`${known}-`)) &&
      [...wired].every((item) => item === known)
    ) {
      return `its subject is the adapter ${known}, so it constructs it by design`;
    }
  }

  return null;
}

export function checkWiring(options: {
  repositoryRoot: string;
  testDirectory: string;
  baseline: string[];
  exceptions: Exception[];
  stems: Set<string>;
}): WiringReport {
  const files = listTestFiles(options.repositoryRoot, options.testDirectory);
  const flagged: string[] = [];
  const timedAndWired: string[] = [];
  const wiredOf = new Map<string, Set<string>>();

  for (const file of files) {
    const text = readFileSync(join(options.repositoryRoot, file), "utf8");

    const wired = wiringThroughHelpers(
      options.repositoryRoot,
      options.testDirectory,
      file,
    );

    if (wired.size > 0) {
      flagged.push(file);
      wiredOf.set(file, wired);

      if (callsTimingHelper(text)) {
        timedAndWired.push(file);
      }
    }
  }

  const named = new Set(options.exceptions.map(({ path }) => path));
  const baseline = new Set(options.baseline);
  const excepted = flagged.filter(
    (file) =>
      named.has(file) ||
      CONTRACT_FOLDERS.test(file) ||
      adapterContractReason(
        file,
        options.stems,
        wiredOf.get(file) ?? new Set(),
      ) !== null,
  );
  const unlisted = flagged.filter(
    (file) => !excepted.includes(file) && !baseline.has(file),
  );
  const stale = options.baseline.filter(
    (line) => !flagged.includes(line) || excepted.includes(line),
  );

  return { flagged, excepted, unlisted, stale, timedAndWired };
}

export function readBaseline(path: string): string[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}
