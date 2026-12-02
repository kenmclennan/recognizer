import type { ProcessStart, ProcessStarts } from "../../src/index.js";

export class FakeProcessStarts implements ProcessStarts {
  private readonly starts = new Map<number, ProcessStart>();

  started(pid: number, atMs: number): void {
    this.starts.set(pid, { kind: "started", atMs });
  }

  unknown(pid: number): void {
    this.starts.set(pid, { kind: "unknown" });
  }

  ended(pid: number): void {
    this.starts.delete(pid);
  }

  startOf(pid: number): ProcessStart {
    return this.starts.get(pid) ?? { kind: "gone" };
  }
}
