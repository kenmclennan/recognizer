import { execFileSync } from "node:child_process";

function git(repositoryRoot: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd: repositoryRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export function fileAtMergeBase(
  repositoryRoot: string,
  path: string,
): string | undefined {
  const base = git(repositoryRoot, [
    "merge-base",
    "HEAD",
    "origin/main",
  ]).trim();

  try {
    return git(repositoryRoot, ["show", `${base}:${path}`]);
  } catch {
    return undefined;
  }
}
