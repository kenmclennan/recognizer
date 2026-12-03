import ts from "typescript";
import { eachNode, SCANNED_ROOTS, sorted, sourceFiles } from "./source-tree.js";

const NAMED_ALONE = [
  "Bash",
  "Glob",
  "Grep",
  "MultiEdit",
  "NotebookEdit",
  "Read",
  "TodoWrite",
  "WebFetch",
  "WebSearch",
];
const NAMED_WITH_ARGUMENTS = [...NAMED_ALONE, "Edit", "Task", "Write"];

function literalText(node: ts.Node): string | undefined {
  if (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateHead(node)
  ) {
    return node.text;
  }

  return undefined;
}

function toolNamed(text: string): string | undefined {
  if (NAMED_ALONE.includes(text)) {
    return text;
  }

  return NAMED_WITH_ARGUMENTS.find((name) => text.startsWith(`${name}(`));
}

function isAdapter(path: string): boolean {
  return path.split("/").includes("adapters");
}

export function noAssistantToolNames(
  repositoryRoot: string,
  roots: string[] = SCANNED_ROOTS,
): string[] {
  return sorted(
    sourceFiles(repositoryRoot, roots)
      .filter((file) => !isAdapter(file.path))
      .flatMap((file) => {
        const lines: string[] = [];

        eachNode(file.tree, (node) => {
          const text = literalText(node);
          const tool = text === undefined ? undefined : toolNamed(text);

          if (tool !== undefined) {
            lines.push(`${file.path}: ${tool}`);
          }
        });

        return lines;
      }),
  );
}
