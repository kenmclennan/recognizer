export type SelectionFileRead =
  | { readonly kind: "read"; readonly value: unknown }
  | { readonly kind: "unreadable"; readonly reason: string }
  | { readonly kind: "invalid"; readonly reason: string };

export interface SelectionFiles {
  readJson(file: string): SelectionFileRead;
  absolute(file: string): string;
}
