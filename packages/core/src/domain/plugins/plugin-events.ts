import {
  EVENT_PREFIX,
  type EventValidator,
  type PluginEvent,
  parseEventLine,
} from "../plugin-event.js";
import type { RunVerdict } from "./run-verdict.js";

export class PluginEvents {
  constructor(
    private readonly stderr: string,
    private readonly valid: EventValidator,
  ) {}

  verdict(): RunVerdict {
    const lines = this.eventLines();

    if (lines.length === 0) {
      return { status: "warn", reason: "the run reported nothing" };
    }

    let unit: string | null = null;
    let started = false;

    for (const line of lines) {
      const parsed = parseEventLine(line, this.valid);

      if (parsed.kind !== "event") {
        const past = PluginEvents.stageTotalProblem(line);

        return {
          status: "fail",
          reason: past ?? `an event line is not a valid event: ${line}`,
        };
      }

      const event: PluginEvent = parsed.event;

      if (
        (event.event === "stage" ||
          event.event === "estimate" ||
          event.event === "result" ||
          event.event === "settled") &&
        !started
      ) {
        return {
          status: "fail",
          reason: `a ${event.event} event came before any start event`,
        };
      }

      if (event.event === "start") {
        started = true;
        unit = event.unit;
      }

      if (event.event === "progress") {
        if (!started) {
          return {
            status: "fail",
            reason: "a progress event came before any start event",
          };
        }

        if (event.done > event.total) {
          return {
            status: "fail",
            reason: `progress reports ${event.done} done of ${event.total}`,
          };
        }

        if (event.unit !== unit) {
          return {
            status: "fail",
            reason: `progress counts ${event.unit}, but the last start counted ${unit}`,
          };
        }
      }
    }

    return { status: "ok" };
  }

  reachedStartTotal(): boolean {
    let total: number | null = null;
    let done: number | null = null;

    for (const line of this.eventLines()) {
      const parsed = parseEventLine(line, this.valid);

      if (parsed.kind !== "event") {
        continue;
      }

      if (parsed.event.event === "start") {
        total = parsed.event.total;
        done = null;
      }

      if (parsed.event.event === "progress") {
        done = parsed.event.done;
      }
    }

    return total !== null && done !== null && done >= total;
  }

  hasDiagnosis(): boolean {
    return this.eventLines().some((line) => {
      const parsed = parseEventLine(line, this.valid);

      return parsed.kind === "event" && parsed.event.event === "diagnosis";
    });
  }

  private eventLines(): string[] {
    return this.stderr
      .split("\n")
      .filter((line) => line.startsWith(EVENT_PREFIX));
  }

  private static stageTotalProblem(line: string): string | null {
    try {
      const value = JSON.parse(line.slice(EVENT_PREFIX.length)) as {
        event?: unknown;
        index?: unknown;
        of?: unknown;
      };

      return value.event === "stage" &&
        typeof value.index === "number" &&
        typeof value.of === "number" &&
        value.index > value.of
        ? `a stage reports index ${value.index} of ${value.of}`
        : null;
    } catch {
      return null;
    }
  }
}
