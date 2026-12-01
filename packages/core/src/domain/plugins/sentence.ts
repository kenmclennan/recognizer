export type Condition =
  | { has: string }
  | { path: string; is: string }
  | { left: string; op: "gt" | "lt" | "eq"; right: string }
  | { left: string; op: "gt" | "lt" | "eq"; value: number };

export interface Variant {
  when?: Condition[];
  text: string;
}

export interface Sentence {
  requires: string[];
  parts: Variant[][];
}

export interface FindingEntry {
  kind: string;
  group: { name: string; means: string; todo: string };
  help: string;
  sentence: Sentence;
}

export interface PublishedFindingEntry extends FindingEntry {
  groupKey: string;
}

export interface SentenceRecord {
  kind: string;
  summary: string;
}

const PATH =
  /^[A-Za-z_][A-Za-z0-9_-]*(\.([A-Za-z0-9_-]+|\*|\?[A-Za-z_][A-Za-z0-9_-]*))*$/;
const SLOT = /\{([^{}]*)\}/g;
const PLURAL = /^plural:[^:{}|]*:[^:{}|]*$/;
const MINUS = /^minus:[0-9]+$/;
const BEFORE_LAST = /^before-last:[^:{}|]+$/;
const JOIN = /^join:[^:{}|]*(:[^:{}|]*)?$/;
const FORMATS = [
  "short",
  "num",
  "whole",
  "percent",
  "span",
  "count",
  "distinct",
  "max",
];
const OLD_FORMATS = new Set(["short", "num", "whole", "percent", "plural"]);

export function matchKind(
  entryKind: string,
  recordKind: string,
): Record<string, string> | null {
  const wanted = entryKind.split(".");
  const actual = recordKind.split(".");

  if (wanted.length !== actual.length) {
    return null;
  }

  const bindings: Record<string, string> = {};

  for (const [index, segment] of wanted.entries()) {
    const value = actual[index] as string;
    const placeholder = /^<([a-z][a-z0-9_]*)>$/.exec(segment);

    if (placeholder !== null) {
      bindings[placeholder[1] as string] = value;
    } else if (segment !== value) {
      return null;
    }
  }

  return bindings;
}

function present(value: unknown): boolean {
  return value !== undefined && value !== null;
}

function walk(current: unknown, segments: string[]): unknown {
  const [segment, ...rest] = segments;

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
        : current.filter((element) => present(walk(element, [field])));
    const found = kept
      .map((element) => walk(element, rest))
      .filter((value) => value !== undefined);

    return found.length === 0 ? undefined : found;
  }

  if (current === null || typeof current !== "object") {
    return undefined;
  }

  return walk((current as Record<string, unknown>)[segment], rest);
}

function lookup(
  path: string,
  record: SentenceRecord,
  bindings: Record<string, string>,
): unknown {
  if (Object.hasOwn(bindings, path)) {
    return bindings[path];
  }

  return walk(record, path.split("."));
}

function elementwise(
  value: unknown,
  apply: (element: unknown) => unknown,
): unknown {
  if (!Array.isArray(value)) {
    return apply(value);
  }

  const mapped = value.map(apply).filter((element) => element !== undefined);

  return mapped.length === 0 ? undefined : mapped;
}

function finiteNumber(value: unknown): number | undefined {
  const number = Number(value);

  return Number.isFinite(number) ? number : undefined;
}

function rounded(
  value: unknown,
  round: (number: number) => number,
): string | undefined {
  const number = finiteNumber(value);
  const result = number === undefined ? undefined : finiteNumber(round(number));

  return result === undefined ? undefined : String(result);
}

function allOrNothing(
  value: unknown,
  apply: (element: unknown) => unknown,
): unknown {
  if (!Array.isArray(value)) {
    return apply(value);
  }

  const mapped = value.map(apply);

  return mapped.length === 0 || mapped.some((element) => element === undefined)
    ? undefined
    : mapped;
}

function maxOf(value: unknown): number | undefined {
  const numbers = elements(value).map(finiteNumber);

  return numbers.length === 0 || numbers.some((number) => number === undefined)
    ? undefined
    : Math.max(...(numbers as number[]));
}

function elements(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [value];
}

function shortOf(value: unknown): string {
  const text = String(value);

  return text.slice(text.lastIndexOf("/") + 1);
}

function spanOf(value: unknown): unknown {
  if (!Array.isArray(value)) {
    return undefined;
  }

  if (value.length > 0 && value.every((element) => Array.isArray(element))) {
    return elementwise(value, spanOf);
  }

  const [start, end] = value as [unknown, unknown];

  return typeof start === "number" && typeof end === "number"
    ? end - start + 1
    : undefined;
}

function beforeLast(value: unknown, separator: string): unknown {
  const text = String(value);
  const at = text.lastIndexOf(separator);

  return at > 0 ? text.slice(0, at) : undefined;
}

function apply(value: unknown, how: string): unknown {
  const [name, first = "", second] = how.split(":") as [
    string,
    string | undefined,
    string | undefined,
  ];

  if (!present(value)) {
    return undefined;
  }

  if (name === "short") {
    return elementwise(value, shortOf);
  }

  if (name === "num") {
    return allOrNothing(value, (element) =>
      rounded(element, (number) => Math.round(number * 100) / 100),
    );
  }

  if (name === "whole") {
    return allOrNothing(value, (element) => rounded(element, Math.round));
  }

  if (name === "span") {
    return spanOf(value);
  }

  if (name === "before-last") {
    return elementwise(value, (element) => beforeLast(element, first));
  }

  if (name === "count") {
    return elements(value).length;
  }

  if (name === "distinct") {
    return new Set(elements(value).map(String)).size;
  }

  if (name === "max") {
    return maxOf(value);
  }

  if (name === "join") {
    const items = elements(value).map(String);

    return second === undefined || items.length < 2
      ? items.join(first)
      : `${items.slice(0, -1).join(first)}${second}${items.at(-1)}`;
  }

  if (name === "plural") {
    return Number(value) === 1 ? first : second;
  }

  if (name === "minus") {
    return finiteNumber(Number(value) - Number(first));
  }

  return rounded(value, (number) => Math.round(number * 100));
}

function evaluate(
  expression: string,
  record: SentenceRecord,
  bindings: Record<string, string>,
): unknown {
  const [path, ...formats] = expression.split("|") as [string, ...string[]];

  return formats.reduce(
    (value, how) => apply(value, how),
    lookup(path, record, bindings),
  );
}

function holds(
  condition: Condition,
  record: SentenceRecord,
  bindings: Record<string, string>,
): boolean {
  if ("has" in condition) {
    return present(evaluate(condition.has, record, bindings));
  }

  if ("is" in condition) {
    return evaluate(condition.path, record, bindings) === condition.is;
  }

  const left = evaluate(condition.left, record, bindings);
  const right =
    "value" in condition
      ? condition.value
      : evaluate(condition.right, record, bindings);

  if (typeof left !== "number" || typeof right !== "number") {
    return false;
  }

  if (condition.op === "gt") {
    return left > right;
  }

  return condition.op === "lt" ? left < right : left === right;
}

function fill(
  text: string,
  record: SentenceRecord,
  bindings: Record<string, string>,
): string | null {
  let absent = false;

  const filled = text.replace(SLOT, (_, slot: string) => {
    const value = evaluate(slot, record, bindings);

    if (!present(value)) {
      absent = true;

      return "";
    }

    return String(value);
  });

  return absent ? null : filled;
}

export function renderSentence(
  entry: FindingEntry,
  record: SentenceRecord,
): string {
  const bindings = matchKind(entry.kind, record.kind);

  if (
    bindings === null ||
    entry.sentence.requires.some(
      (path) => !present(lookup(path, record, bindings)),
    )
  ) {
    return record.summary;
  }

  const pieces: string[] = [];

  for (const part of entry.sentence.parts) {
    const chosen = part.find((variant) =>
      (variant.when ?? []).every((condition) =>
        holds(condition, record, bindings),
      ),
    );

    if (chosen === undefined) {
      continue;
    }

    const filled = fill(chosen.text, record, bindings);

    if (filled === null) {
      return record.summary;
    }

    pieces.push(filled);
  }

  return pieces.join("");
}

function validFormat(how: string): boolean {
  return (
    FORMATS.includes(how) ||
    PLURAL.test(how) ||
    MINUS.test(how) ||
    BEFORE_LAST.test(how) ||
    JOIN.test(how)
  );
}

function newThing(path: string, formats: string[]): string | null {
  const form = path
    .split(".")
    .find((segment) => segment === "*" || segment.startsWith("?"));

  if (form !== undefined) {
    return `the path form ${form.startsWith("?") ? "?field" : "*"}`;
  }

  const added = formats.find(
    (how) => !OLD_FORMATS.has(how.split(":")[0] ?? ""),
  );

  if (added !== undefined) {
    return `the format ${added.split(":")[0]}`;
  }

  return formats.length > 1 ? "a chain of formats" : null;
}

function expressionProblems(
  label: string,
  expression: string,
  protocol: number | undefined,
  plain: boolean,
): string[] {
  const [path = "", ...formats] = expression.split("|");
  const problems: string[] = [];

  if (!PATH.test(path)) {
    problems.push(`${path} is not a dotted path`);
  }

  for (const how of formats) {
    if (!validFormat(how)) {
      problems.push(`${label} has the unknown format ${how}`);
    }
  }

  if (plain && formats.length > 0) {
    problems.push(`${expression} is not a dotted path`);
  }

  const added = newThing(path, formats);

  if (protocol !== undefined && protocol < 5 && added !== null) {
    problems.push(`${label} uses ${added}, which needs protocol 5`);
  }

  return problems;
}

function conditionExpressions(condition: Condition): string[] {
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

export function sentenceProblems(
  sentence: Sentence,
  protocol?: number,
): string[] {
  const problems = sentence.requires.flatMap((path) =>
    expressionProblems(path, path, undefined, true),
  );

  for (const part of sentence.parts) {
    for (const variant of part) {
      for (const condition of variant.when ?? []) {
        for (const expression of conditionExpressions(condition)) {
          problems.push(
            ...expressionProblems(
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

      for (const match of variant.text.matchAll(SLOT)) {
        const slot = match[1] as string;

        problems.push(
          ...expressionProblems(`slot {${slot}}`, slot, protocol, false),
        );
      }
    }
  }

  return problems;
}
