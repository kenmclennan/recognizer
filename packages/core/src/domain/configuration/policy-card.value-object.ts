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

const STRING_LIST = {
  type: "array",
  minItems: 1,
  items: { type: "string", minLength: 1 },
};

export const POLICY_RECOMMENDATION_SCHEMA = {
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
              globs: STRING_LIST,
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
              paths: STRING_LIST,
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
              from: STRING_LIST,
              to: STRING_LIST,
              both: { type: "boolean" },
              why: { type: "string" },
              based_on: { type: "string" },
            },
            required: ["kind", "\u0066rom", "to", "both", "why", "based_on"],
            additionalProperties: false,
          },
        ],
      },
    },
  },
  required: ["entries"],
  additionalProperties: false,
};
