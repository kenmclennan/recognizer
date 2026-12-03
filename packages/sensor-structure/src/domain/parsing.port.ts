import type { Parsers } from "./measurement/duplication/syntax.port.js";

export interface Parsing {
  loadParsers(grammars: readonly string[]): Promise<Parsers>;
}
