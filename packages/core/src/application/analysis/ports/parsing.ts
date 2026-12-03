import type { Grammar } from "../../../domain/analysis/duplication/grammar-rule.value-object.js";
import type { SyntaxParser } from "../../../domain/analysis/duplication/syntax.port.js";

export type Parsers = ReadonlyMap<Grammar, SyntaxParser>;

export interface Parsing {
  loadParsers(grammars: readonly string[]): Promise<Parsers>;
}
