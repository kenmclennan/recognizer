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

export function entriesOf(repositoryRoot: string, path: string): FolderEntry[] {
  const absolute = join(repositoryRoot, path);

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

function scannedPathsUnder(repositoryRoot: string, path: string): string[] {
  return entriesOf(repositoryRoot, path).flatMap((entry) => {
    if (entry.folder) {
      return scannedPathsUnder(repositoryRoot, entry.path);
    }

    return isScanned(entry.name) ? [entry.path] : [];
  });
}

function isScanned(name: string): boolean {
  return name.endsWith(".ts") && !name.endsWith(".d.ts");
}

export function isUnder(path: string, root: string): boolean {
  return path.startsWith(`${root}/`);
}

export function sourceFiles(
  repositoryRoot: string,
  roots: string[] = SCANNED_ROOTS,
): SourceFile[] {
  return roots
    .flatMap((root) => scannedPathsUnder(repositoryRoot, root))
    .map((path) => ({
      path,
      tree: ts.createSourceFile(
        path,
        readFileSync(join(repositoryRoot, path), "utf8"),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TS,
      ),
    }));
}

export function eachNode(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => eachNode(child, visit));
}

export function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === kind)
  );
}

export function isExported(node: ts.Node): boolean {
  return hasModifier(node, ts.SyntaxKind.ExportKeyword);
}

export function pascalCase(kebab: string): string {
  return kebab
    .split("-")
    .filter((part) => part !== "")
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join("");
}

export function sorted(lines: string[]): string[] {
  return [...lines].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
