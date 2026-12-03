import type { Grammar } from "./grammar-rule.value-object.js";

export interface SyntaxPoint {
  readonly row: number;
}

export interface SyntaxNode {
  readonly id: number;
  readonly firstChild: SyntaxNode | null;
  readonly type: string;
  readonly text: string;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly startPosition: SyntaxPoint;
  readonly endPosition: SyntaxPoint;
  readonly hasError: boolean;
  readonly parent: SyntaxNode | null;
  readonly childCount: number;
  readonly namedChildCount: number;
  readonly children: readonly (SyntaxNode | null)[];
  readonly namedChildren: readonly (SyntaxNode | null)[];
  childForFieldName(name: string): SyntaxNode | null;
}

export interface SyntaxTree {
  delete(): void;
  readonly rootNode: SyntaxNode;
}

export interface SyntaxParser {
  parse(source: string): SyntaxTree | null;
}

export type Parsers = ReadonlyMap<Grammar, SyntaxParser>;
