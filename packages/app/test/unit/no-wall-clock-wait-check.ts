import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

export type Exception = { path: string; reason: string };

export type WaitReport = {
  flagged: string[];
  excepted: string[];
  unlisted: string[];
  stale: string[];
};

const FOLDERS = ["adapter-contract", "end-to-end", "real"];

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      return entry.name === "node_modules" ? [] : filesUnder(path);
    }

    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

export function listTypeScriptFiles(
  repositoryRoot: string,
  testDirectory: string,
): string[] {
  return filesUnder(join(repositoryRoot, testDirectory))
    .map((file) => relative(repositoryRoot, file))
    .sort();
}

export function inAllowedFolder(path: string): boolean {
  return path.split("/").some((segment) => FOLDERS.includes(segment));
}

const ZERO_DELAY = /^0+$/;
const ALWAYS_WAITING = [
  /(?<![\w$])setInterval\(/,
  /(?<![\w$])waitFor\(/,
  /(?<![\w$])expect\.poll\(/,
  /(?<![\w$])waitForTimeout\(/,
  /["']node:timers\/promises["']/,
];
const TIMEOUT_CALL = new RegExp(
  `(?<![\\w$])${["set", "Timeout"].join("")}\\(`,
  "g",
);

function skipQuoted(text: string, start: number): number {
  const quote = text[start];
  let index = start + 1;

  while (index < text.length && text[index] !== quote) {
    if (text[index] === "\\") {
      index += 1;
    } else if (
      quote === "`" &&
      text[index] === "$" &&
      text[index + 1] === "{"
    ) {
      index = skipBraces(text, index + 1);
    }

    index += 1;
  }

  return index;
}

function skipBraces(text: string, open: number): number {
  let depth = 0;
  let index = open;

  while (index < text.length) {
    const char = text[index] ?? "";

    if (char === '"' || char === "'" || char === "`") {
      index = skipQuoted(text, index);
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;

      if (depth === 0) {
        return index;
      }
    }

    index += 1;
  }

  return index;
}

function callDelays(text: string): string[] {
  const delays: string[] = [];

  for (const match of text.matchAll(TIMEOUT_CALL)) {
    const arguments_: string[] = [];
    let depth = 0;
    let current = "";
    let index = match.index + match[0].length;

    while (index < text.length) {
      const char = text[index] ?? "";

      if (char === '"' || char === "'" || char === "`") {
        const end = skipQuoted(text, index);

        current += text.slice(index, end + 1);
        index = end + 1;

        continue;
      }

      if (char === "(" || char === "[" || char === "{") {
        depth += 1;
      } else if (char === ")" || char === "]" || char === "}") {
        if (depth === 0) {
          break;
        }

        depth -= 1;
      } else if (char === "," && depth === 0) {
        arguments_.push(current);
        current = "";
        index += 1;

        continue;
      }

      current += char;
      index += 1;
    }

    if (current.trim() !== "") {
      arguments_.push(current);
    }

    if (arguments_.length > 1) {
      delays.push((arguments_[arguments_.length - 1] ?? "").trim());
    }
  }

  return delays;
}

export function waitsOnWallClock(text: string): boolean {
  return (
    ALWAYS_WAITING.some((pattern) => pattern.test(text)) ||
    callDelays(text).some((delay) => !ZERO_DELAY.test(delay))
  );
}

export function readBaseline(path: string): string[] {
  return existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "" && !line.startsWith("#"))
    : [];
}

export function checkWaiting(options: {
  repositoryRoot: string;
  testDirectory: string;
  baseline: string[];
  exceptions: Exception[];
}): WaitReport {
  const files = listTypeScriptFiles(
    options.repositoryRoot,
    options.testDirectory,
  );
  const excepted = options.exceptions.map((one) => one.path);
  const flagged = files.filter(
    (file) =>
      !inAllowedFolder(file) &&
      !excepted.includes(file) &&
      waitsOnWallClock(
        readFileSync(join(options.repositoryRoot, file), "utf8"),
      ),
  );

  return {
    flagged,
    excepted: files.filter((file) => excepted.includes(file)),
    unlisted: flagged.filter((file) => !options.baseline.includes(file)),
    stale: options.baseline.filter((line) => !flagged.includes(line)),
  };
}
