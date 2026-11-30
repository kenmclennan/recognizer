export interface CurrentTests {
  digest(root: string): string | null;
}

export interface BaselineText {
  hash(root: string): string;
}

export interface ResponsibilitiesText {
  hash(root: string): string;
}
