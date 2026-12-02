import { join } from "node:path";
import { RepositoryRoot } from "@recognizer/core";

export const MARKER_FILE = "scan-running.json";
export const PROGRESS_FILE = "scan-running.progress.jsonl";
export const ANSWER_FILE = "scan-running.answer.json";

export function markerPath(root: string): string {
  return join(root, RepositoryRoot.FOLDER, "cache", MARKER_FILE);
}

export function progressPath(root: string): string {
  return join(root, RepositoryRoot.FOLDER, "cache", PROGRESS_FILE);
}

export function answerPath(root: string): string {
  return join(root, RepositoryRoot.FOLDER, "cache", ANSWER_FILE);
}
