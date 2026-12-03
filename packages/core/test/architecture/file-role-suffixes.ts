import { posix } from "node:path";
import {
  APPLICATION,
  CLI,
  DOMAIN,
  Lines,
  SENSOR_STRUCTURE,
  SourceTree,
  TreePath,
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

export class FileRoleSuffixes {
  constructor(
    private readonly repositoryRoot: string,
    private readonly roots: string[] = [DOMAIN, APPLICATION, ADAPTERS],
  ) {}

  violations(): string[] {
    return new Lines(
      this.roots.flatMap((root) =>
        new SourceTree(this.repositoryRoot)
          .files([root])
          .flatMap((file) => this.violation(file.path, root)),
      ),
    ).sorted();
  }

  private isDomainRole(name: string): boolean {
    return (
      DOMAIN_SUFFIXES.some((suffix) => name.endsWith(suffix)) ||
      name === "error.ts" ||
      name.endsWith("-error.ts") ||
      name.endsWith("-errors.ts")
    );
  }

  private technologyOf(path: string, root: string): string | undefined {
    if (!root.endsWith("/adapters") || !new TreePath(path).isUnder(root)) {
      return undefined;
    }

    const parts = path.slice(root.length + 1).split("/");

    return parts.length > 1 ? parts[0] : undefined;
  }

  private violation(path: string, root: string): string[] {
    const name = posix.basename(path);

    if (new TreePath(path).isUnder(DOMAIN)) {
      return this.isDomainRole(name) ? [] : [`${path}: no domain role suffix`];
    }

    if (new TreePath(path).isUnder(APPLICATION)) {
      return APPLICATION_SUFFIXES.some((suffix) => name.endsWith(suffix))
        ? []
        : [`${path}: not a .use-case.ts, .port.ts or .service.ts`];
    }

    const technology = this.technologyOf(path, root);

    return technology === undefined || name.startsWith(`${technology}-`)
      ? []
      : [`${path}: not named after its technology (${technology})`];
  }
}
