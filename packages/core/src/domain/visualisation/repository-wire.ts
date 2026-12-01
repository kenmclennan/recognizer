import {
  type Call,
  Dependency,
  type DependencyFields,
  Library,
  type TestImport,
  type UnresolvedImport,
} from "../dependency.js";
import type { Extraction } from "../extraction.js";
import { File, type FileFields } from "../file.js";
import { Member } from "../member.js";
import { Repository } from "../repository.js";

export interface RepositoryWire {
  readonly files: readonly FileFields[];
  readonly dependencies: readonly DependencyFields[];
  readonly libraries: readonly {
    readonly id: string;
    readonly name: string;
  }[];
  readonly calls: readonly Call[];
  readonly unresolvedImports: readonly UnresolvedImport[];
  readonly testImports: readonly TestImport[];
  readonly extractions: readonly Extraction[];
}

export function repositoryToWire(repository: Repository): RepositoryWire {
  return {
    files: repository.files,
    dependencies: repository.dependencies,
    libraries: repository.libraries,
    calls: repository.calls,
    unresolvedImports: repository.unresolvedImports,
    testImports: repository.testImports,
    extractions: repository.extractions,
  };
}

export function repositoryFromWire(wire: RepositoryWire): Repository {
  return Repository.of({
    files: wire.files.map(
      (file) =>
        new File({
          ...file,
          members: file.members.map((member) => new Member(member)),
        }),
    ),
    dependencies: wire.dependencies.map((one) => new Dependency(one)),
    libraries: wire.libraries.map((one) => new Library(one)),
    calls: wire.calls,
    unresolvedImports: wire.unresolvedImports,
    testImports: wire.testImports,
    extractions: wire.extractions,
  });
}
