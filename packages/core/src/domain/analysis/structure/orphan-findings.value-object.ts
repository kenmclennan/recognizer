import { Library } from "../../dependency.js";
import type { Repository } from "../../repository.js";
import type { LanguageBehaviour } from "../language-behaviour.value-object.js";
import { PolicyCheck } from "../policy-check.value-object.js";
import { type PolicyRule, PolicyRules } from "../policy-rule.value-object.js";
import { Warning } from "../warning.entity.js";
import { EntryPointSpecification } from "./entry-point.specification.js";
import {
  LIBRARY_API_HINT,
  TestImporters,
} from "./test-importers.value-object.js";
import { TestOnlyModule } from "./test-only-module.value-object.js";

interface Supertype {
  readonly from: string;
  readonly to: string;
}

export class OrphanFindings {
  private static readonly SUPERTYPE_KINDS = new Set(["inherits", "implements"]);

  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null,
    private readonly behaviour: LanguageBehaviour,
  ) {}

  warnings(
    entryPoints: readonly string[],
    entryAnnotations: readonly string[],
  ): Warning[] {
    const { repository, policy, behaviour } = this;
    const { ids, edges, declarations } = new PolicyCheck(
      repository,
      policy,
    ).keptGraph();
    const linked = new Set(
      repository.files
        .filter((file) => behaviour.linksSupertypes(file.language))
        .map((file) => file.path),
    );
    const real = edges.filter(
      (edge) => edge.from !== edge.to && !Library.owns(edge.to),
    );
    const supertypes = real
      .filter(
        (edge) =>
          OrphanFindings.SUPERTYPE_KINDS.has(edge.kind) &&
          linked.has(edge.from),
      )
      .map((edge) => ({ from: edge.from, to: edge.to }));
    const supertypePairs = new Set(
      supertypes.map((edge) => `${edge.from}\0${edge.to}`),
    );
    const imported = new Set([
      ...real
        .filter((edge) => !supertypePairs.has(`${edge.from}\0${edge.to}`))
        .map((edge) => edge.to),
      ...declarations.map((edge) => edge.to),
    ]);
    const entry = new EntryPointSpecification(
      new PolicyRules(policy).entries(),
      entryPoints,
      behaviour,
    );
    const scanned = new Set(
      repository.files
        .filter(
          (file) =>
            file.entryPoint ||
            file.annotations.some((name) => entryAnnotations.includes(name)),
        )
        .map((file) => file.path),
    );
    const testImporters = TestImporters.in(repository);
    const reached = this.reached(
      ids,
      imported,
      (id) => entry.isSatisfiedBy(id, scanned.has(id)),
      supertypes,
    );

    return [...ids]
      .filter((id) => !reached.has(id))
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((id) => this.warningFor(id, testImporters));
  }

  private warningFor(id: string, testImporters: TestImporters): Warning {
    const importers = testImporters.importersOf(id);
    const base = {
      id: `orphan:${id}`,
      kind: "orphan" as const,
      principle: "dead-code",
    };

    if (importers.length === 0) {
      return new Warning({
        ...base,
        summary: `${id} is imported by no file and is not an entry point${LIBRARY_API_HINT}`,
        fixPattern: "remove-or-wire-orphan",
        files: [id],
      });
    }

    return new Warning({
      ...base,
      summary: new TestOnlyModule(id, importers).summary(),
      fixPattern: "move-orphan-to-tests",
      files: [id],
      testImporters: importers,
    });
  }

  private reached(
    ids: Set<string>,
    imported: Set<string>,
    isEntry: (id: string) => boolean,
    supertypes: readonly Supertype[],
  ): Set<string> {
    const reached = new Set<string>();

    for (const id of ids) {
      if (imported.has(id) || isEntry(id)) {
        reached.add(id);
      }
    }

    const actuals = this.repository.files.filter(
      (file) => file.actualOf.length > 0 && ids.has(file.path),
    );
    let grew = true;

    while (grew) {
      grew = false;

      for (const file of actuals) {
        if (
          !reached.has(file.path) &&
          file.actualOf.some((expect) => reached.has(expect))
        ) {
          reached.add(file.path);
          grew = true;
        }
      }

      for (const { from, to } of supertypes) {
        if (reached.has(to) && !reached.has(from)) {
          reached.add(from);
          grew = true;
        }

        if (reached.has(from) && !reached.has(to)) {
          reached.add(to);
          grew = true;
        }
      }
    }

    return reached;
  }
}
