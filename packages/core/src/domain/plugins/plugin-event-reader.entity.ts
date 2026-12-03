import type { Diagnosis } from "../analysis/diagnosis.value-object.js";
import {
  EVENT_PREFIX,
  type PluginEvent,
  type SuiteDuration,
} from "./plugin-event.event.js";
import {
  type EventCheck,
  PluginEventLine,
} from "./plugin-event-line.value-object.js";

export class PluginEventReader {
  private readonly invalid: string[] = [];
  private readonly diagnoses: Diagnosis[] = [];
  private readonly worked: number[] = [];
  private readonly staged: { readonly name: string; readonly at: number }[] =
    [];

  constructor(
    private readonly check: EventCheck,
    private readonly now: () => number,
    private readonly onEvent?: (event: PluginEvent) => void,
  ) {}

  line(line: string): boolean {
    const parsed = new PluginEventLine(line).read(this.check);

    if (parsed.kind === "invalid") {
      this.invalid.push(line);

      return true;
    }

    if (parsed.kind === "text") {
      return false;
    }

    const { event } = parsed;

    if (event.event === "diagnosis") {
      this.diagnoses.push({
        code: event.code,
        line: event.text,
        ...(event.fix === undefined ? {} : { fix: event.fix }),
      });
    }

    if (
      event.event === "progress" &&
      event.done > 0 &&
      this.worked.length === 0
    ) {
      this.worked.push(this.now());
    }

    if (event.event === "stage") {
      this.staged.push({ name: event.name, at: this.now() });
    }

    this.onEvent?.(event);

    return true;
  }

  keep(stderr: string): string {
    const kept = stderr
      .split("\n")
      .filter((line) => !line.startsWith(EVENT_PREFIX))
      .join("\n");
    const invalid = this.invalid.length;

    if (invalid === 0) {
      return kept;
    }

    const note = `ignored ${invalid} invalid event ${invalid === 1 ? "line" : "lines"}`;

    return kept.trim() === "" ? `${note}\n` : `${kept.trimEnd()}\n${note}\n`;
  }

  diagnosis(): Diagnosis | null {
    return this.diagnoses.at(-1) ?? null;
  }

  firstWorked(): number | null {
    return this.worked[0] ?? null;
  }

  suites(): SuiteDuration[] {
    const end = this.now();

    return this.staged.map(({ name, at }, index) => ({
      name,
      duration_ms: Math.max(
        0,
        Math.round((this.staged[index + 1]?.at ?? end) - at),
      ),
    }));
  }
}
