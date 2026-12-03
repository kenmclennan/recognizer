import type { Parsers } from "@recognizer/core";

export interface Parsing {
  loadParsers(grammars: readonly string[]): Promise<Parsers>;
}
