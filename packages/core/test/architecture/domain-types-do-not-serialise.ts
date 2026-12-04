import ts from "typescript";
import {
  APP,
  CLI,
  DOMAIN,
  Lines,
  SENSOR_STRUCTURE,
  SourceTree,
  TreePath,
} from "./source-tree.js";

const CORE = "packages/core/src";

const ROLES = [".entity.ts", ".value-object.ts", ".event.ts"];

const WRITERS = ["toJSON"];

const READERS = ["fromJson", "fromJSON", "fromWire", "revive", "revived"];

export class DomainTypesDoNotSerialise {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = [CORE, CLI, APP, SENSOR_STRUCTURE],
  ) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .files(this.roots)
        .filter((file) => this.isDomain(file.path))
        .flatMap((file) =>
          file.tree.statements
            .filter(ts.isClassDeclaration)
            .flatMap((type) =>
              type.members
                .filter((member) => this.serialises(member))
                .map(
                  (member) =>
                    `${file.path}: ${type.name?.text ?? "default"}.${this.nameOf(member)}`,
                ),
            ),
        ),
    ).sorted();
  }

  private isDomain(path: string): boolean {
    return (
      new TreePath(path).isUnder(DOMAIN) ||
      ROLES.some((role) => path.endsWith(role))
    );
  }

  private nameOf(member: ts.ClassElement): string {
    return member.name !== undefined && ts.isIdentifier(member.name)
      ? member.name.text
      : "";
  }

  private isStatic(member: ts.ClassElement): boolean {
    return (
      ts.canHaveModifiers(member) &&
      (ts.getModifiers(member) ?? []).some(
        (modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword,
      )
    );
  }

  private serialises(member: ts.ClassElement): boolean {
    if (!ts.isMethodDeclaration(member) && !ts.isPropertyDeclaration(member)) {
      return false;
    }

    const name = this.nameOf(member);

    return this.isStatic(member)
      ? READERS.includes(name)
      : WRITERS.includes(name);
  }
}
