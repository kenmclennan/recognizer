import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import {
  APPLICATION,
  type FolderEntry,
  KebabName,
  Lines,
  SourceTree,
  SyntaxNode,
} from "./source-tree.js";

const SERVICES = "services";

const SERVICE_SUFFIX = ".service.ts";

export class UseCaseLayout {
  constructor(private readonly repositoryRoot: string) {}

  violations(): string[] {
    return new Lines(
      new SourceTree(this.repositoryRoot)
        .entriesOf(APPLICATION)
        .flatMap((entry) => {
          if (!entry.folder) {
            return [`${entry.path}: not inside a subdomain`];
          }

          return entry.name === SERVICES
            ? this.servicesFolder(entry.path)
            : this.subdomainFolder(entry.path);
        }),
    ).sorted();
  }

  private exportsDeclaration(
    path: string,
    name: string,
    matches: (statement: ts.Statement) => boolean,
  ): boolean {
    const tree = ts.createSourceFile(
      path,
      readFileSync(join(this.repositoryRoot, path), "utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );

    return tree.statements.some(
      (statement) =>
        matches(statement) &&
        new SyntaxNode(statement).isExported() &&
        (statement as ts.ClassDeclaration | ts.InterfaceDeclaration).name
          ?.text === name,
    );
  }

  private servicesFolder(folder: string): string[] {
    return new SourceTree(this.repositoryRoot)
      .entriesOf(folder)
      .flatMap((entry) => {
        if (entry.folder || !entry.name.endsWith(SERVICE_SUFFIX)) {
          return [`${entry.path}: not a .service.ts`];
        }

        const service = `${new KebabName(entry.name.slice(0, -SERVICE_SUFFIX.length)).pascalCase()}Service`;

        return this.exportsDeclaration(
          entry.path,
          service,
          ts.isClassDeclaration,
        )
          ? []
          : [`${entry.path}: exports no class ${service}`];
      });
  }

  private useCaseFolder(folder: FolderEntry): string[] {
    const entries = new SourceTree(this.repositoryRoot).entriesOf(folder.path);
    const useCase = `${folder.name}.use-case.ts`;
    const port = `${folder.name}.port.ts`;

    if (!entries.some((entry) => !entry.folder && entry.name === useCase)) {
      return [`${folder.path}: folder holds no ${useCase}`];
    }

    const name = new KebabName(folder.name).pascalCase();
    const hasPort = entries.some(
      (entry) => !entry.folder && entry.name === port,
    );

    return [
      ...(hasPort ? [] : [`${folder.path}: folder holds no ${port}`]),
      ...entries.flatMap((entry) => {
        if (entry.folder || (entry.name !== useCase && entry.name !== port)) {
          return [`${entry.path}: not the folder's use case or port`];
        }

        if (entry.name === useCase) {
          return this.exportsDeclaration(
            entry.path,
            `${name}UseCase`,
            ts.isClassDeclaration,
          )
            ? []
            : [`${entry.path}: exports no class ${name}UseCase`];
        }

        return this.exportsDeclaration(
          entry.path,
          name,
          ts.isInterfaceDeclaration,
        )
          ? []
          : [`${entry.path}: exports no interface ${name}`];
      }),
    ];
  }

  private subdomainFolder(folder: string): string[] {
    return new SourceTree(this.repositoryRoot)
      .entriesOf(folder)
      .flatMap((entry) => {
        if (!entry.folder) {
          return [`${entry.path}: not inside a use-case folder`];
        }

        return entry.name === SERVICES
          ? this.servicesFolder(entry.path)
          : this.useCaseFolder(entry);
      });
  }
}
