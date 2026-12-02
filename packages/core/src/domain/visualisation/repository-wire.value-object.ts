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

export interface RepositoryWireFields {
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

export class RepositoryWire implements RepositoryWireFields {
  readonly files: readonly FileFields[];
  readonly dependencies: readonly DependencyFields[];
  readonly libraries: RepositoryWireFields["libraries"];
  readonly calls: readonly Call[];
  readonly unresolvedImports: readonly UnresolvedImport[];
  readonly testImports: readonly TestImport[];
  readonly extractions: readonly Extraction[];

  constructor(fields: RepositoryWireFields) {
    this.files = fields.files;
    this.dependencies = fields.dependencies;
    this.libraries = fields.libraries;
    this.calls = fields.calls;
    this.unresolvedImports = fields.unresolvedImports;
    this.testImports = fields.testImports;
    this.extractions = fields.extractions;
  }

  static of(repository: Repository): RepositoryWire {
    return new RepositoryWire({
      files: repository.files,
      dependencies: repository.dependencies,
      libraries: repository.libraries,
      calls: repository.calls,
      unresolvedImports: repository.unresolvedImports,
      testImports: repository.testImports,
      extractions: repository.extractions,
    });
  }

  repository(): Repository {
    return Repository.of({
      files: this.files.map(
        (file) =>
          new File({
            ...file,
            members: file.members.map((member) => new Member(member)),
          }),
      ),
      dependencies: this.dependencies.map((one) => new Dependency(one)),
      libraries: this.libraries.map((one) => new Library(one)),
      calls: this.calls,
      unresolvedImports: this.unresolvedImports,
      testImports: this.testImports,
      extractions: this.extractions,
    });
  }
}
