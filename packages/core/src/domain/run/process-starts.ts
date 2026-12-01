export type ProcessStart =
  | { kind: "gone" }
  | { kind: "unknown" }
  | { kind: "started"; atMs: number };

export interface ProcessStarts {
  startOf(pid: number): ProcessStart;
}
