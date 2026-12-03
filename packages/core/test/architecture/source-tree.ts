import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import ts from "typescript";

export const DOMAIN = "packages/core/src/domain";
export const APPLICATION = "packages/core/src/application";
export const CLI = "packages/cli/src";
export const APP = "packages/app/src";

export const SCANNED_ROOTS = [DOMAIN, APPLICATION, CLI, APP];

export const SENSOR_STRUCTURE = "packages/sensor-structure/src";

export type SourceFile = {
  path: string;
  tree: ts.SourceFile;
};

export type FolderEntry = {
  name: string;
  path: string;
  folder: boolean;
};

export class SourceTree {
  constructor(readonly root: string) {}

  entriesOf(path: string): FolderEntry[] {
    const absolute = join(this.root, path);

    if (!existsSync(absolute) || !statSync(absolute).isDirectory()) {
      return [];
    }

    return readdirSync(absolute, { withFileTypes: true })
      .map((entry) => ({
        name: entry.name,
        path: posix.join(path, entry.name),
        folder: entry.isDirectory(),
      }))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  files(roots: readonly string[] = SCANNED_ROOTS): SourceFile[] {
    return roots
      .flatMap((root) => this.scannedPathsUnder(root))
      .map((path) => ({
        path,
        tree: ts.createSourceFile(
          path,
          readFileSync(join(this.root, path), "utf8"),
          ts.ScriptTarget.Latest,
          true,
          ts.ScriptKind.TS,
        ),
      }));
  }

  private scannedPathsUnder(path: string): string[] {
    return this.entriesOf(path).flatMap((entry) => {
      if (entry.folder) {
        return this.scannedPathsUnder(entry.path);
      }

      return this.isScanned(entry.name) ? [entry.path] : [];
    });
  }

  private isScanned(name: string): boolean {
    return name.endsWith(".ts") && !name.endsWith(".d.ts");
  }
}

export class TreePath {
  constructor(readonly text: string) {}

  isUnder(root: string): boolean {
    return this.text.startsWith(`${root}/`);
  }
}

export class SyntaxNode {
  constructor(readonly node: ts.Node) {}

  each(visit: (node: ts.Node) => void): void {
    visit(this.node);
    ts.forEachChild(this.node, (child) => new SyntaxNode(child).each(visit));
  }

  has(kind: ts.SyntaxKind): boolean {
    return (
      ts.canHaveModifiers(this.node) &&
      (ts.getModifiers(this.node) ?? []).some(
        (modifier) => modifier.kind === kind,
      )
    );
  }

  isExported(): boolean {
    return this.has(ts.SyntaxKind.ExportKeyword);
  }
}

export class KebabName {
  constructor(readonly text: string) {}

  pascalCase(): string {
    return this.text
      .split("-")
      .filter((part) => part !== "")
      .map((part) => part[0]?.toUpperCase() + part.slice(1))
      .join("");
  }
}

export class Lines {
  constructor(readonly lines: readonly string[]) {}

  sorted(): string[] {
    return [...this.lines].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }
}
