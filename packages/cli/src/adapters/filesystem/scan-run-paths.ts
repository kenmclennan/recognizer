import { join } from "node:path";

export const MARKER_FILE = "scan-running.json";
export const PROGRESS_FILE = "scan-running.progress.jsonl";
export const ANSWER_FILE = "scan-running.answer.json";

export function markerPath(root: string): string {
  return join(root, ".recognizer", "cache", MARKER_FILE);
}

export function progressPath(root: string): string {
  return join(root, ".recognizer", "cache", PROGRESS_FILE);
}

export function answerPath(root: string): string {
  return join(root, ".recognizer", "cache", ANSWER_FILE);
}
