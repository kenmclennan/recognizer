import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import {
  APPLICATION,
  entriesOf,
  type FolderEntry,
  isExported,
  pascalCase,
  sorted,
} from "./source-tree.js";

const SERVICES = "services";
const SERVICE_SUFFIX = ".service.ts";

function exportsDeclaration(
  repositoryRoot: string,
  path: string,
  name: string,
  matches: (statement: ts.Statement) => boolean,
): boolean {
  const tree = ts.createSourceFile(
    path,
    readFileSync(join(repositoryRoot, path), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );

  return tree.statements.some(
    (statement) =>
      matches(statement) &&
      isExported(statement) &&
      (statement as ts.ClassDeclaration | ts.InterfaceDeclaration).name
        ?.text === name,
  );
}

function servicesFolder(repositoryRoot: string, folder: string): string[] {
  return entriesOf(repositoryRoot, folder).flatMap((entry) => {
    if (entry.folder || !entry.name.endsWith(SERVICE_SUFFIX)) {
      return [`${entry.path}: not a .service.ts`];
    }

    const service = `${pascalCase(entry.name.slice(0, -SERVICE_SUFFIX.length))}Service`;

    return exportsDeclaration(
      repositoryRoot,
      entry.path,
      service,
      ts.isClassDeclaration,
    )
      ? []
      : [`${entry.path}: exports no class ${service}`];
  });
}

function useCaseFolder(repositoryRoot: string, folder: FolderEntry): string[] {
  const entries = entriesOf(repositoryRoot, folder.path);
  const useCase = `${folder.name}.use-case.ts`;
  const port = `${folder.name}.port.ts`;

  if (!entries.some((entry) => !entry.folder && entry.name === useCase)) {
    return [`${folder.path}: folder holds no ${useCase}`];
  }

  const name = pascalCase(folder.name);
  const hasPort = entries.some((entry) => !entry.folder && entry.name === port);

  return [
    ...(hasPort ? [] : [`${folder.path}: folder holds no ${port}`]),
    ...entries.flatMap((entry) => {
      if (entry.folder || (entry.name !== useCase && entry.name !== port)) {
        return [`${entry.path}: not the folder's use case or port`];
      }

      if (entry.name === useCase) {
        return exportsDeclaration(
          repositoryRoot,
          entry.path,
          `${name}UseCase`,
          ts.isClassDeclaration,
        )
          ? []
          : [`${entry.path}: exports no class ${name}UseCase`];
      }

      return exportsDeclaration(
        repositoryRoot,
        entry.path,
        name,
        ts.isInterfaceDeclaration,
      )
        ? []
        : [`${entry.path}: exports no interface ${name}`];
    }),
  ];
}

function subdomainFolder(repositoryRoot: string, folder: string): string[] {
  return entriesOf(repositoryRoot, folder).flatMap((entry) => {
    if (!entry.folder) {
      return [`${entry.path}: not inside a use-case folder`];
    }

    return entry.name === SERVICES
      ? servicesFolder(repositoryRoot, entry.path)
      : useCaseFolder(repositoryRoot, entry);
  });
}

export function useCaseLayout(repositoryRoot: string): string[] {
  return sorted(
    entriesOf(repositoryRoot, APPLICATION).flatMap((entry) => {
      if (!entry.folder) {
        return [`${entry.path}: not inside a subdomain`];
      }

      return entry.name === SERVICES
        ? servicesFolder(repositoryRoot, entry.path)
        : subdomainFolder(repositoryRoot, entry.path);
    }),
  );
}
