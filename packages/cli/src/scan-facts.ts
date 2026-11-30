import { RECOGNIZER_FOLDER } from "@recognizer/core";
import type { Io } from "./cli.js";

export function resolveCommit(io: Io, root: string): string | null {
  const result = io.run("git", ["-C", root, "rev-parse", "HEAD"]);
  const commit = result.stdout.trim();

  return result.started && result.status === 0 && commit !== "" ? commit : null;
}

export function dirtyPaths(io: Io, root: string): string[] | null {
  const result = io.run("git", [
    "-C",
    root,
    "status",
    "--porcelain",
    "--",
    ".",
    `:!${RECOGNIZER_FOLDER}`,
  ]);

  if (!result.started || result.status !== 0) {
    return null;
  }

  return result.stdout
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => line.slice(3));
}

export function isDirty(io: Io, root: string): boolean {
  const paths = dirtyPaths(io, root);

  return paths === null || paths.length > 0;
}
