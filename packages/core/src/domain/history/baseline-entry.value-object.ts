export interface Identity {
  readonly from: string;
  readonly to: string;
  readonly kind: string;
}

export interface IdEntry {
  readonly id: string;
}

export type BaselineEntry = Identity | IdEntry;
