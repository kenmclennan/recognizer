import type { KeyedDocument } from "../../../domain/configuration/keyed-nodes.js";

export type Rewrite =
  | { op: "remove-key"; name: string }
  | {
      op: "append-rules";
      name: string;
      rules: { from: string[]; to: string[] }[];
    }
  | { op: "fold-into-list"; from: string; list: string; items: string[] }
  | { op: "keep-header" };

export interface KeyedText {
  open(text: string, subject: string): KeyedDocument | { refused: string };
  plain(text: string): { value: unknown } | { invalid: string };
  rewrite(text: string, rewrites: Rewrite[]): string;
}
