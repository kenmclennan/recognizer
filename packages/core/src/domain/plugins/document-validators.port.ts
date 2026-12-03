import type { PluginFacts } from "./plugin-manifest.value-object.js";

export type ParsedDocument =
  | { readonly parsed: true; readonly document: unknown }
  | { readonly parsed: false };

export type DocumentParser = (text: string) => ParsedDocument;

export interface DocumentValidators {
  readonly facts: PluginFacts;
  parse(text: string): ParsedDocument;
  manifest(value: unknown): string | null;
  scan(value: unknown): string | null;
  findings(
    value: unknown,
    expected?: { readonly name?: string },
  ): string | null;
  check(value: unknown): string | null;
  event(value: unknown): boolean;
}
