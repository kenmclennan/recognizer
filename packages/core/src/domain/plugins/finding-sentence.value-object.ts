import { KindPattern } from "../analysis/finding-groups.value-object.js";

export type Condition =
  | { readonly has: string }
  | { readonly path: string; readonly is: string }
  | {
      readonly left: string;
      readonly op: "gt" | "lt" | "eq";
      readonly right: string;
    }
  | {
      readonly left: string;
      readonly op: "gt" | "lt" | "eq";
      readonly value: number;
    };

export interface Variant {
  readonly when?: Condition[];
  readonly text: string;
}

export interface Sentence {
  readonly requires: string[];
  readonly parts: Variant[][];
}

export interface FindingEntry {
  readonly kind: string;
  readonly group: {
    readonly name: string;
    readonly means: string;
    readonly todo: string;
  };
  readonly help: string;
  readonly sentence: Sentence;
}

export interface PublishedFindingEntry extends FindingEntry {
  readonly groupKey: string;
}

export interface SentenceRecord {
  readonly kind: string;
  readonly summary: string;
}

class SentenceValue {
  constructor(private readonly value: unknown) {}

  present(): boolean {
    return this.value !== undefined && this.value !== null;
  }

  walk(segments: string[]): unknown {
    const [segment, ...rest] = segments;
    const current = this.value;

    if (segment === undefined) {
      return current;
    }

    if (segment === "*" || segment.startsWith("?")) {
      if (!Array.isArray(current)) {
        return undefined;
      }

      const field = segment.slice(1);
      const kept =
        segment === "*"
          ? current
          : current.filter((element) =>
              new SentenceValue(
                new SentenceValue(element).walk([field]),
              ).present(),
            );
      const found = kept
        .map((element) => new SentenceValue(element).walk(rest))
        .filter((value) => value !== undefined);

      return found.length === 0 ? undefined : found;
    }

    if (current === null || typeof current !== "object") {
      return undefined;
    }

    return new SentenceValue(
      (current as Record<string, unknown>)[segment],
    ).walk(rest);
  }

  apply(how: string): unknown {
    const [name, first = "", second] = how.split(":") as [
      string,
      string | undefined,
      string | undefined,
    ];

    if (!this.present()) {
      return undefined;
    }

    if (name === "short") {
      return this.elementwise((element) => element.short());
    }

    if (name === "num") {
      return this.allOrNothing((element) =>
        element.rounded((number) => Math.round(number * 100) / 100),
      );
    }

    if (name === "whole") {
      return this.allOrNothing((element) => element.rounded(Math.round));
    }

    if (name === "span") {
      return this.span();
    }

    if (name === "before-last") {
      return this.elementwise((element) => element.beforeLast(first));
    }

    if (name === "count") {
      return this.elements().length;
    }

    if (name === "distinct") {
      return new Set(this.elements().map(String)).size;
    }

    if (name === "max") {
      return this.max();
    }

    if (name === "join") {
      const items = this.elements().map(String);

      return second === undefined || items.length < 2
        ? items.join(first)
        : `${items.slice(0, -1).join(first)}${second}${items.at(-1)}`;
    }

    if (name === "plural") {
      return Number(this.value) === 1 ? first : second;
    }

    if (name === "minus") {
      return new SentenceValue(
        Number(this.value) - Number(first),
      ).finiteNumber();
    }

    return this.rounded((number) => Math.round(number * 100));
  }

  private elementwise(apply: (element: SentenceValue) => unknown): unknown {
    if (!Array.isArray(this.value)) {
      return apply(this);
    }

    const mapped = this.value
      .map((element) => apply(new SentenceValue(element)))
      .filter((element) => element !== undefined);

    return mapped.length === 0 ? undefined : mapped;
  }

  private finiteNumber(): number | undefined {
    const number = Number(this.value);

    return Number.isFinite(number) ? number : undefined;
  }

  private rounded(round: (number: number) => number): string | undefined {
    const number = this.finiteNumber();
    const result =
      number === undefined
        ? undefined
        : new SentenceValue(round(number)).finiteNumber();

    return result === undefined ? undefined : String(result);
  }

  private allOrNothing(apply: (element: SentenceValue) => unknown): unknown {
    if (!Array.isArray(this.value)) {
      return apply(this);
    }

    const mapped = this.value.map((element) =>
      apply(new SentenceValue(element)),
    );

    return mapped.length === 0 ||
      mapped.some((element) => element === undefined)
      ? undefined
      : mapped;
  }

  private max(): number | undefined {
    const numbers = this.elements().map((element) =>
      new SentenceValue(element).finiteNumber(),
    );

    return numbers.length === 0 ||
      numbers.some((number) => number === undefined)
      ? undefined
      : Math.max(...(numbers as number[]));
  }

  private elements(): unknown[] {
    return Array.isArray(this.value) ? this.value : [this.value];
  }

  private short(): string {
    const text = String(this.value);

    return text.slice(text.lastIndexOf("/") + 1);
  }

  private span(): unknown {
    const value = this.value;

    if (!Array.isArray(value)) {
      return undefined;
    }

    if (value.length > 0 && value.every((element) => Array.isArray(element))) {
      return this.elementwise((element) => element.span());
    }

    const [start, end] = value as [unknown, unknown];

    return typeof start === "number" && typeof end === "number"
      ? end - start + 1
      : undefined;
  }

  private beforeLast(separator: string): unknown {
    const text = String(this.value);
    const at = text.lastIndexOf(separator);

    return at > 0 ? text.slice(0, at) : undefined;
  }
}

class SentenceReading {
  private static readonly SLOT = /\{([^{}]*)\}/g;

  constructor(
    private readonly record: SentenceRecord,
    private readonly bindings: Record<string, string>,
  ) {}

  lookup(dotted: string): unknown {
    if (Object.hasOwn(this.bindings, dotted)) {
      return this.bindings[dotted];
    }

    return new SentenceValue(this.record).walk(dotted.split("."));
  }

  holds(condition: Condition): boolean {
    if ("has" in condition) {
      return new SentenceValue(this.evaluate(condition.has)).present();
    }

    if ("is" in condition) {
      return this.evaluate(condition.path) === condition.is;
    }

    const left = this.evaluate(condition.left);
    const right =
      "value" in condition ? condition.value : this.evaluate(condition.right);

    if (typeof left !== "number" || typeof right !== "number") {
      return false;
    }

    if (condition.op === "gt") {
      return left > right;
    }

    return condition.op === "lt" ? left < right : left === right;
  }

  fill(text: string): string | null {
    let absent = false;

    const filled = text.replace(SentenceReading.SLOT, (_, slot: string) => {
      const value = this.evaluate(slot);

      if (!new SentenceValue(value).present()) {
        absent = true;

        return "";
      }

      return String(value);
    });

    return absent ? null : filled;
  }

  private evaluate(expression: string): unknown {
    const [dotted, ...formats] = expression.split("|") as [string, ...string[]];

    return formats.reduce(
      (value, how) => new SentenceValue(value).apply(how),
      this.lookup(dotted),
    );
  }
}

export class FindingSentence {
  private static readonly DOTTED =
    /^[A-Za-z_][A-Za-z0-9_-]*(\.([A-Za-z0-9_-]+|\*|\?[A-Za-z_][A-Za-z0-9_-]*))*$/;
  private static readonly SLOT = /\{([^{}]*)\}/g;
  private static readonly PLURAL = /^plural:[^:{}|]*:[^:{}|]*$/;
  private static readonly MINUS = /^minus:[0-9]+$/;
  private static readonly BEFORE_LAST = /^before-last:[^:{}|]+$/;
  private static readonly JOIN = /^join:[^:{}|]*(:[^:{}|]*)?$/;
  private static readonly FORMATS = [
    "short",
    "num",
    "whole",
    "percent",
    "span",
    "count",
    "distinct",
    "max",
  ];
  private static readonly OLD_FORMATS = new Set([
    "short",
    "num",
    "whole",
    "percent",
    "plural",
  ]);

  constructor(
    private readonly entry: Pick<FindingEntry, "kind" | "sentence">,
  ) {}

  render(record: SentenceRecord): string {
    const bindings = new KindPattern(this.entry.kind).match(record.kind);

    if (bindings === null) {
      return record.summary;
    }

    const reading = new SentenceReading(record, bindings);

    if (
      this.entry.sentence.requires.some(
        (dotted) => !new SentenceValue(reading.lookup(dotted)).present(),
      )
    ) {
      return record.summary;
    }

    const pieces: string[] = [];

    for (const part of this.entry.sentence.parts) {
      const chosen = part.find((variant) =>
        (variant.when ?? []).every((condition) => reading.holds(condition)),
      );

      if (chosen === undefined) {
        continue;
      }

      const filled = reading.fill(chosen.text);

      if (filled === null) {
        return record.summary;
      }

      pieces.push(filled);
    }

    return pieces.join("");
  }

  problems(protocol?: number): string[] {
    const sentence = this.entry.sentence;
    const problems = sentence.requires.flatMap((dotted) =>
      FindingSentence.expressionProblems(dotted, dotted, undefined, true),
    );

    for (const part of sentence.parts) {
      for (const variant of part) {
        for (const condition of variant.when ?? []) {
          for (const expression of FindingSentence.conditionExpressions(
            condition,
          )) {
            problems.push(
              ...FindingSentence.expressionProblems(
                `condition ${expression}`,
                expression,
                protocol,
                false,
              ),
            );
          }

          if ("value" in condition && protocol !== undefined && protocol < 5) {
            problems.push(
              `condition ${condition.left} uses a value comparison, which needs protocol 5`,
            );
          }
        }

        for (const match of variant.text.matchAll(FindingSentence.SLOT)) {
          const slot = match[1] as string;

          problems.push(
            ...FindingSentence.expressionProblems(
              `slot {${slot}}`,
              slot,
              protocol,
              false,
            ),
          );
        }
      }
    }

    return problems;
  }

  private static validFormat(how: string): boolean {
    return (
      FindingSentence.FORMATS.includes(how) ||
      FindingSentence.PLURAL.test(how) ||
      FindingSentence.MINUS.test(how) ||
      FindingSentence.BEFORE_LAST.test(how) ||
      FindingSentence.JOIN.test(how)
    );
  }

  private static newThing(dotted: string, formats: string[]): string | null {
    const form = dotted
      .split(".")
      .find((segment) => segment === "*" || segment.startsWith("?"));

    if (form !== undefined) {
      return `the path form ${form.startsWith("?") ? "?field" : "*"}`;
    }

    const added = formats.find(
      (how) => !FindingSentence.OLD_FORMATS.has(how.split(":")[0] ?? ""),
    );

    if (added !== undefined) {
      return `the format ${added.split(":")[0]}`;
    }

    return formats.length > 1 ? "a chain of formats" : null;
  }

  private static expressionProblems(
    label: string,
    expression: string,
    protocol: number | undefined,
    plain: boolean,
  ): string[] {
    const [dotted = "", ...formats] = expression.split("|");
    const problems: string[] = [];

    if (!FindingSentence.DOTTED.test(dotted)) {
      problems.push(`${dotted} is not a dotted path`);
    }

    for (const how of formats) {
      if (!FindingSentence.validFormat(how)) {
        problems.push(`${label} has the unknown format ${how}`);
      }
    }

    if (plain && formats.length > 0) {
      problems.push(`${expression} is not a dotted path`);
    }

    const added = FindingSentence.newThing(dotted, formats);

    if (protocol !== undefined && protocol < 5 && added !== null) {
      problems.push(`${label} uses ${added}, which needs protocol 5`);
    }

    return problems;
  }

  private static conditionExpressions(condition: Condition): string[] {
    if ("has" in condition) {
      return [condition.has];
    }

    if ("is" in condition) {
      return [condition.path];
    }

    return "value" in condition
      ? [condition.left]
      : [condition.left, condition.right];
  }
}
