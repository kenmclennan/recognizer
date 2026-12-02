import { posix } from "node:path";
import {
  APPLICATION,
  CLI,
  DOMAIN,
  isUnder,
  sorted,
  sourceFiles,
} from "./source-tree.js";

const ADAPTERS = `${CLI}/adapters`;

const DOMAIN_SUFFIXES = [
  ".entity.ts",
  ".value-object.ts",
  ".event.ts",
  ".specification.ts",
  ".repository.ts",
  ".port.ts",
];

const APPLICATION_SUFFIXES = [".use-case.ts", ".port.ts", ".service.ts"];

function isDomainRole(name: string): boolean {
  return (
    DOMAIN_SUFFIXES.some((suffix) => name.endsWith(suffix)) ||
    name === "error.ts" ||
    name.endsWith("-error.ts") ||
    name.endsWith("-errors.ts")
  );
}

function technologyOf(path: string): string | undefined {
  if (!isUnder(path, ADAPTERS)) {
    return undefined;
  }

  const parts = path.slice(ADAPTERS.length + 1).split("/");

  return parts.length > 1 ? parts[0] : undefined;
}

function violation(path: string): string[] {
  const name = posix.basename(path);

  if (isUnder(path, DOMAIN)) {
    return isDomainRole(name) ? [] : [`${path}: no domain role suffix`];
  }

  if (isUnder(path, APPLICATION)) {
    return APPLICATION_SUFFIXES.some((suffix) => name.endsWith(suffix))
      ? []
      : [`${path}: not a .use-case.ts, .port.ts or .service.ts`];
  }

  const technology = technologyOf(path);

  return technology === undefined || name.startsWith(`${technology}-`)
    ? []
    : [`${path}: not named after its technology (${technology})`];
}

export function fileRoleSuffixes(repositoryRoot: string): string[] {
  return sorted(
    sourceFiles(repositoryRoot, [DOMAIN, APPLICATION, ADAPTERS]).flatMap(
      (file) => violation(file.path),
    ),
  );
}
