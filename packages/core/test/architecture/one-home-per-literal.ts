import ts from "typescript";
import { eachNode, sorted, sourceFiles } from "./source-tree.js";

const COMMIT_LENGTH = 40;
const HEX_QUANTIFIER = /\[0-9(?:a-f|A-F|a-fA-F|A-Fa-f)\]\{(\d+)(,(\d*))?\}/g;
const PLUGIN_NAME_PATTERNS = [
  "[a-z0-9][a-z0-9_-]*",
  "[A-Za-z0-9][A-Za-z0-9_-]*",
];
const RECOGNIZER_FOLDER = /(^|\/)\.recognizer(\/|$)/;

function admitsCommitLength(
  low: string,
  range: string | undefined,
  high: string | undefined,
): boolean {
  const least = Number(low);

  if (range === undefined) {
    return least === COMMIT_LENGTH;
  }

  return (
    least <= COMMIT_LENGTH && (high === "" || COMMIT_LENGTH <= Number(high))
  );
}

function holdsCommitId(text: string): boolean {
  return [...text.matchAll(HEX_QUANTIFIER)].some(([, low, range, high]) =>
    admitsCommitLength(low ?? "", range, high),
  );
}

function literalText(node: ts.Node): string | undefined {
  if (
    ts.isRegularExpressionLiteral(node) ||
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateHead(node) ||
    ts.isTemplateMiddle(node) ||
    ts.isTemplateTail(node)
  ) {
    return node.text;
  }

  return undefined;
}

function patternsIn(text: string): string[] {
  return [
    ...(holdsCommitId(text) ? ["commit-id pattern"] : []),
    ...(PLUGIN_NAME_PATTERNS.some((pattern) => text.includes(pattern))
      ? ["plugin-name pattern"]
      : []),
    ...(RECOGNIZER_FOLDER.test(text) ? [".recognizer folder name"] : []),
  ];
}

export function oneHomePerLiteral(repositoryRoot: string): string[] {
  return sorted(
    sourceFiles(repositoryRoot).flatMap((file) => {
      const lines: string[] = [];

      eachNode(file.tree, (node) => {
        const text = literalText(node);

        if (text !== undefined) {
          for (const pattern of patternsIn(text)) {
            lines.push(`${file.path}: ${pattern}`);
          }
        }
      });

      return lines;
    }),
  );
}
