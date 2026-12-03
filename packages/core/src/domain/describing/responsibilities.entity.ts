import type { DescriberRef } from "./describer-ref.value-object.js";
import {
  InvalidResponsibility,
  type LineStatusReason,
  type Responsibility,
} from "./responsibility.value-object.js";

export type ResponsibilityStateView =
  | { kind: "current"; line: string }
  | { kind: "out-of-date"; line: string; reasons: readonly LineStatusReason[] }
  | { kind: "missing" }
  | { kind: "unknown"; reason: string };

export interface DescribedStanding {
  readonly described: readonly string[];
  readonly stale: readonly string[];
}

export class Responsibilities {
  readonly #lines: ReadonlyMap<string, Responsibility>;

  constructor(lines: Iterable<readonly [string, Responsibility]> = []) {
    this.#lines = new Map(lines);
  }

  static line(fields: Responsibility): Responsibility {
    if (/[\r\n]/.test(fields.line)) {
      throw new InvalidResponsibility(["responsibility line has a line break"]);
    }

    if (fields.line.trim() === "") {
      throw new InvalidResponsibility(["responsibility line is blank"]);
    }

    if (!/^[0-9a-f]{64}$/.test(fields.sourceHash)) {
      throw new InvalidResponsibility([
        "responsibility sourceHash is not 64 lowercase hex characters",
      ]);
    }

    if (fields.describer.length === 0) {
      throw new InvalidResponsibility(["responsibility describer is empty"]);
    }

    if (fields.describer.some((item) => item === "")) {
      throw new InvalidResponsibility([
        "responsibility describer has an empty item",
      ]);
    }

    if (fields.version === "") {
      throw new InvalidResponsibility(["responsibility version is empty"]);
    }

    return {
      line: fields.line,
      sourceHash: fields.sourceHash,
      describer: [...fields.describer],
      version: fields.version,
    };
  }

  get(id: string): Responsibility | undefined {
    return this.#lines.get(id);
  }

  with(id: string, line: Responsibility): Responsibilities {
    return new Responsibilities([...this.#lines, [id, line]]);
  }

  without(id: string): Responsibilities {
    return new Responsibilities(
      [...this.#lines].filter(([held]) => held !== id),
    );
  }

  ids(): string[] {
    return [...this.#lines.keys()].sort();
  }

  standing(
    modules: readonly string[],
    hashes: ReadonlyMap<string, string>,
    describer: DescriberRef,
  ): DescribedStanding {
    const described: string[] = [];
    const stale: string[] = [];

    for (const id of modules) {
      const kind = describer.kindOf(this.get(id), hashes.get(id));

      if (kind !== "missing") {
        described.push(id);
      }

      if (kind !== "current") {
        stale.push(id);
      }
    }

    return { described, stale };
  }

  stateOf(
    id: string,
    hash: string | undefined,
    describer: DescriberRef | null,
  ): ResponsibilityStateView {
    const entry = this.get(id);

    if (entry === undefined) {
      return { kind: "missing" };
    }

    if (describer === null) {
      return {
        kind: "out-of-date",
        line: entry.line,
        reasons: ["describer", "version"],
      };
    }

    if (hash === undefined) {
      return { kind: "out-of-date", line: entry.line, reasons: ["source"] };
    }

    const status = describer.statusOf(entry, hash);

    return status.status === "out-of-date"
      ? { kind: "out-of-date", line: entry.line, reasons: status.reasons }
      : { kind: "current", line: entry.line };
  }
}
