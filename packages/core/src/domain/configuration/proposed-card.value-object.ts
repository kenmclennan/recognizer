import type { PolicyCard } from "./policy-card.value-object.js";

export class ProposedCard {
  private constructor(readonly card: PolicyCard) {}

  static of(card: PolicyCard): ProposedCard {
    return new ProposedCard(card);
  }

  static parse(value: unknown): ProposedCard | null {
    if (!ProposedCard.isRecord(value) || typeof value.why !== "string") {
      return null;
    }

    if (typeof value.based_on !== "string") {
      return null;
    }

    const shared = { why: value.why, based_on: value.based_on };

    if (
      value.kind === "ignore" &&
      ProposedCard.isStrings(value.globs) &&
      ProposedCard.hasOnly(value, ["kind", "globs", "why", "based_on"])
    ) {
      return new ProposedCard({
        kind: "ignore",
        globs: value.globs,
        ...shared,
      });
    }

    if (
      value.kind === "entry" &&
      ProposedCard.isStrings(value.paths) &&
      ProposedCard.hasOnly(value, ["kind", "paths", "why", "based_on"])
    ) {
      return new ProposedCard({ kind: "entry", paths: value.paths, ...shared });
    }

    if (
      value.kind === "forbid" &&
      ProposedCard.isStrings(value.from) &&
      ProposedCard.isStrings(value.to) &&
      typeof value.both === "boolean" &&
      ProposedCard.hasOnly(value, [
        "kind",
        "\u0066rom",
        "to",
        "both",
        "why",
        "based_on",
      ])
    ) {
      return new ProposedCard({
        kind: "forbid",
        from: value.from,
        to: value.to,
        both: value.both,
        ...shared,
      });
    }

    return null;
  }

  private static isStrings(value: unknown): value is string[] {
    return (
      Array.isArray(value) &&
      value.length > 0 &&
      value.every((item) => typeof item === "string" && item !== "")
    );
  }

  private static isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }

  private static hasOnly(
    record: Record<string, unknown>,
    keys: string[],
  ): boolean {
    return Object.keys(record).every((key) => keys.includes(key));
  }

  commands(): string[][] {
    const card = this.card;

    if (card.kind === "ignore") {
      return card.globs.map((glob) => [
        "recognizer",
        "policy",
        "--add",
        "ignore",
        glob,
      ]);
    }

    if (card.kind === "entry") {
      return card.paths.map((path) => [
        "recognizer",
        "policy",
        "--add",
        "entry",
        path,
      ]);
    }

    return card.both
      ? [
          this.forbidArgv(card.from, card.to),
          this.forbidArgv(card.to, card.from),
        ]
      : [this.forbidArgv(card.from, card.to)];
  }

  summary(): string {
    const card = this.card;

    if (card.kind === "ignore") {
      return `ignore ${card.globs.join(", ")}`;
    }

    if (card.kind === "entry") {
      return `entry ${card.paths.join(", ")}`;
    }

    return `files in ${card.from.join(", ")} must not import ${card.both ? "each other" : `from ${card.to.join(", ")}`}`;
  }

  private forbidArgv(from: string[], to: string[]): string[] {
    return [
      "recognizer",
      "policy",
      "--add-forbid",
      ...from.flatMap((glob) => ["--\u0066rom", glob]),
      ...to.flatMap((glob) => ["--to", glob]),
    ];
  }
}
