export interface IgnoreCardWire {
  kind: "ignore";
  globs: string[];
  why: string;
  based_on: string;
}

export interface EntryCardWire {
  kind: "entry";
  paths: string[];
  why: string;
  based_on: string;
}

export interface ForbidCardWire {
  kind: "forbid";
  from: string[];
  to: string[];
  both: boolean;
  why: string;
  based_on: string;
  today?: { count: number; example: string | null };
}

export type PolicyCardWire = IgnoreCardWire | EntryCardWire | ForbidCardWire;

export interface DroppedCardWire {
  index: number;
  kind: string;
  summary: string;
  reason: string;
}

export interface RecommendationWire {
  entries: PolicyCardWire[];
  dropped: DroppedCardWire[];
}
