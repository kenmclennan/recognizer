import ts from "typescript";
import { Lines, SCANNED_ROOTS, SourceTree, SyntaxNode } from "./source-tree.js";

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

export class NoAssistantToolNames {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = SCANNED_ROOTS,
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .filter((file) => !this.isAdapter(file.path))
        .flatMap((file) => {
          const lines: string[] = [];

          new SyntaxNode(file.tree).each((node) => {
            const text = this.literalText(node);
            const tool = text === undefined ? undefined : this.toolNamed(text);

            if (tool !== undefined) {
              lines.push(`${file.path}: ${tool}`);
            }
          });

          return lines;
        }),
    ).sorted();
  }

  private literalText(node: ts.Node): string | undefined {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node)
    ) {
      return node.text;
    }

    return undefined;
  }

  private toolNamed(text: string): string | undefined {
    if (NAMED_ALONE.includes(text)) {
      return text;
    }

    return NAMED_WITH_ARGUMENTS.find((name) => text.startsWith(`${name}(`));
  }

  private isAdapter(path: string): boolean {
    return path.split("/").includes("adapters");
  }
}
