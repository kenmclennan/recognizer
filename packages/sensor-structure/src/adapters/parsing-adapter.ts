import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Parser } from "web-tree-sitter";
import type { Grammar } from "../domain/measurement/duplication/grammar-rule.port.js";
import type { Parsers } from "../domain/measurement/duplication/syntax.port.js";
import type { Parsing } from "../domain/parsing.port.js";

export const GRAMMAR_DIRECTORY = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "grammars",
);

export class ParsingAdapter implements Parsing {
  constructor(private readonly directory: string = GRAMMAR_DIRECTORY) {}

  async loadParsers(grammars: readonly string[]): Promise<Parsers> {
    const wanted = [...new Set(grammars)];
    const parsers = new Map<Grammar, Parser>();

    if (wanted.length === 0) {
      return parsers;
    }

    for (const grammar of wanted) {
      if (!existsSync(join(this.directory, `${grammar}.wasm`))) {
        throw new Error(`no grammar named ${grammar} is vendored`);
      }
    }

    const { Language, Parser } = await import("web-tree-sitter");

    await Parser.init();

    for (const grammar of wanted) {
      const parser = new Parser();

      parser.setLanguage(
        await Language.load(join(this.directory, `${grammar}.wasm`)),
      );
      parsers.set(grammar, parser);
    }

    return parsers;
  }
}
