import { TimedEntry } from "../run/run-record.value-object.js";
import type { ExtractResult } from "./scanners.port.js";

export class ScannerRefusal {
  constructor(
    private readonly language: string,
    private readonly reason: string,
    private readonly message: string,
  ) {}

  result(): ExtractResult {
    const entry = TimedEntry.of(this.language, {
      command: [],
      status: null,
      stderr: "",
      duration_ms: 0,
      reason: `${this.reason} - ${this.message}`,
    }).entry();

    return {
      ok: false,
      entry,
      reason: this.reason,
      message: this.message,
    };
  }
}
