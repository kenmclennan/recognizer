import type { ParsedDocument } from "./document-validators.port.js";
import {
  EVENT_PREFIX,
  type ParsedLine,
  type PluginEvent,
} from "./plugin-event.event.js";

export interface EventCheck {
  parse(text: string): ParsedDocument;
  event(value: unknown): boolean;
}

export class PluginEventLine {
  constructor(private readonly text: string) {}

  isEvent(): boolean {
    return this.text.startsWith(EVENT_PREFIX);
  }

  read(check: EventCheck): ParsedLine {
    if (!this.isEvent()) {
      return { kind: "text" };
    }

    const read = check.parse(this.text.slice(EVENT_PREFIX.length));

    if (!read.parsed) {
      return { kind: "invalid" };
    }

    if (!check.event(read.document) || this.stagePastItsTotal(read.document)) {
      return { kind: "invalid" };
    }

    return { kind: "event", event: read.document as PluginEvent };
  }

  private stagePastItsTotal(value: unknown): boolean {
    const event = value as {
      readonly event?: unknown;
      readonly index?: unknown;
      readonly of?: unknown;
    };

    return (
      event.event === "stage" &&
      typeof event.index === "number" &&
      typeof event.of === "number" &&
      event.index > event.of
    );
  }
}
