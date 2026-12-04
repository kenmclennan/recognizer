export interface IgnoreCard {
  readonly kind: "ignore";
  readonly globs: string[];
  readonly why: string;
  readonly based_on: string;
}

export interface EntryCard {
  readonly kind: "entry";
  readonly paths: string[];
  readonly why: string;
  readonly based_on: string;
}

export interface ForbidCard {
  readonly kind: "forbid";
  readonly from: string[];
  readonly to: string[];
  readonly both: boolean;
  readonly why: string;
  readonly based_on: string;
  readonly today?: { count: number; example: string | null };
}

export type PolicyCard = IgnoreCard | EntryCard | ForbidCard;

export interface DroppedCard {
  readonly index: number;
  readonly kind: string;
  readonly summary: string;
  readonly reason: string;
}

export interface Recommendation {
  readonly entries: PolicyCard[];
  readonly dropped: DroppedCard[];
}

export class PolicyRecommendationSchema {
  private readonly stringList = {
    type: "array",
    minItems: 1,
    items: { type: "string", minLength: 1 },
  };

  document(): Record<string, unknown> {
    return {
      type: "object",
      properties: {
        entries: {
          type: "array",
          items: {
            oneOf: [
              {
                type: "object",
                properties: {
                  kind: { const: "ignore" },
                  globs: this.stringList,
                  why: { type: "string" },
                  based_on: { type: "string" },
                },
                required: ["kind", "globs", "why", "based_on"],
                additionalProperties: false,
              },
              {
                type: "object",
                properties: {
                  kind: { const: "entry" },
                  paths: this.stringList,
                  why: { type: "string" },
                  based_on: { type: "string" },
                },
                required: ["kind", "paths", "why", "based_on"],
                additionalProperties: false,
              },
              {
                type: "object",
                properties: {
                  kind: { const: "forbid" },
                  from: this.stringList,
                  to: this.stringList,
                  both: { type: "boolean" },
                  why: { type: "string" },
                  based_on: { type: "string" },
                },
                required: [
                  "kind",
                  "\u0066rom",
                  "to",
                  "both",
                  "why",
                  "based_on",
                ],
                additionalProperties: false,
              },
            ],
          },
        },
      },
      required: ["entries"],
      additionalProperties: false,
    };
  }

  text(): string {
    return JSON.stringify(this.document());
  }
}
