import { posix } from "node:path";
import {
  APPLICATION,
  CLI,
  DOMAIN,
  isUnder,
  SENSOR_STRUCTURE,
  sorted,
  sourceFiles,
} from "./source-tree.js";

const ADAPTERS = `${CLI}/adapters`;

export const SENSOR_STRUCTURE_ROOTS = [`${SENSOR_STRUCTURE}/adapters`];

const DOMAIN_SUFFIXES = [
  ".entity.ts",
  ".value-object.ts",
  ".event.ts",
  ".specification.ts",
  ".repository.ts",
  ".port.ts",
  ".domain-service.ts",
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

function technologyOf(path: string, root: string): string | undefined {
  if (!root.endsWith("/adapters") || !isUnder(path, root)) {
    return undefined;
  }

  const parts = path.slice(root.length + 1).split("/");

  return parts.length > 1 ? parts[0] : undefined;
}

function violation(path: string, root: string): string[] {
  const name = posix.basename(path);

  if (isUnder(path, DOMAIN)) {
    return isDomainRole(name) ? [] : [`${path}: no domain role suffix`];
  }

  if (isUnder(path, APPLICATION)) {
    return APPLICATION_SUFFIXES.some((suffix) => name.endsWith(suffix))
      ? []
      : [`${path}: not a .use-case.ts, .port.ts or .service.ts`];
  }

  const technology = technologyOf(path, root);

  return technology === undefined || name.startsWith(`${technology}-`)
    ? []
    : [`${path}: not named after its technology (${technology})`];
}

export function fileRoleSuffixes(
  repositoryRoot: string,
  roots: string[] = [DOMAIN, APPLICATION, ADAPTERS],
): string[] {
  return sorted(
    roots.flatMap((root) =>
      sourceFiles(repositoryRoot, [root]).flatMap((file) =>
        violation(file.path, root),
      ),
    ),
  );
}
