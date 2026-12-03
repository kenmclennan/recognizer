import type { Grammar } from "./duplication/grammar-rule.value-object.js";
import type { SyntaxParser } from "./duplication/syntax.port.js";

export type Parsers = ReadonlyMap<Grammar, SyntaxParser>;

export interface Parsing {
  loadParsers(grammars: readonly string[]): Promise<Parsers>;
}
