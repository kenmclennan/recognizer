import type { DocumentParser } from "./document-validators.port.js";
import {
  EVENT_PREFIX,
  type EventValidator,
  type PluginEvent,
} from "./plugin-event.event.js";
import {
  type EventCheck,
  PluginEventLine,
} from "./plugin-event-line.value-object.js";
import { RunVerdict } from "./run-verdict.value-object.js";

export class PluginEvents {
  constructor(
    private readonly stderr: string,
    private readonly valid: EventValidator,
    private readonly parse: DocumentParser,
  ) {}

  verdict(): RunVerdict {
    const lines = this.eventLines();

    if (lines.length === 0) {
      return RunVerdict.warn("the run reported nothing");
    }

    let unit: string | null = null;
    let started = false;

    for (const line of lines) {
      const parsed = new PluginEventLine(line).read(this.check());

      if (parsed.kind !== "event") {
        const past = this.stageTotalProblem(line);

        return RunVerdict.fail(
          past ?? `an event line is not a valid event: ${line}`,
        );
      }

      const event: PluginEvent = parsed.event;

      if (
        (event.event === "stage" ||
          event.event === "estimate" ||
          event.event === "result" ||
          event.event === "settled") &&
        !started
      ) {
        return RunVerdict.fail(
          `a ${event.event} event came before any start event`,
        );
      }

      if (event.event === "start") {
        started = true;
        unit = event.unit;
      }

      if (event.event === "progress") {
        if (!started) {
          return RunVerdict.fail(
            "a progress event came before any start event",
          );
        }

        if (event.done > event.total) {
          return RunVerdict.fail(
            `progress reports ${event.done} done of ${event.total}`,
          );
        }

        if (event.unit !== unit) {
          return RunVerdict.fail(
            `progress counts ${event.unit}, but the last start counted ${unit}`,
          );
        }
      }
    }

    return RunVerdict.ok();
  }

  reachedStartTotal(): boolean {
    let total: number | null = null;
    let done: number | null = null;

    for (const line of this.eventLines()) {
      const parsed = new PluginEventLine(line).read(this.check());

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
      const parsed = new PluginEventLine(line).read(this.check());

      return parsed.kind === "event" && parsed.event.event === "diagnosis";
    });
  }

  private check(): EventCheck {
    return { parse: this.parse, event: this.valid };
  }

  private eventLines(): string[] {
    return this.stderr
      .split("\n")
      .filter((line) => line.startsWith(EVENT_PREFIX));
  }

  private stageTotalProblem(line: string): string | null {
    const read = this.parse(line.slice(EVENT_PREFIX.length));

    if (
      !read.parsed ||
      read.document === null ||
      typeof read.document !== "object"
    ) {
      return null;
    }

    const value = read.document as {
      readonly event?: unknown;
      readonly index?: unknown;
      readonly of?: unknown;
    };

    return value.event === "stage" &&
      typeof value.index === "number" &&
      typeof value.of === "number" &&
      value.index > value.of
      ? `a stage reports index ${value.index} of ${value.of}`
      : null;
  }
}
