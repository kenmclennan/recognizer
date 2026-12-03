import { type Dependency, Library } from "../../dependency.js";
import type { Member } from "../../member.js";
import type { Repository } from "../../repository.js";
import type { LanguageBehaviour } from "../language-behaviour.value-object.js";
import { PolicyCheck } from "../policy-check.value-object.js";
import { type PolicyRule, PolicyRules } from "../policy-rule.value-object.js";
import { Warning } from "../warning.entity.js";
import { EntryPointSpecification } from "./entry-point.specification.js";
import { TestImporters } from "./test-importers.value-object.js";
import { TestOnlyNames } from "./test-only-names.value-object.js";

interface UsedNames {
  readonly named: Map<string, Set<string>>;
  readonly whole: Set<string>;
}

export class UnusedExportFindings {
  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null,
    private readonly behaviour: LanguageBehaviour,
  ) {}

  warnings(entryPoints: readonly string[]): Warning[] {
    const { repository, policy } = this;
    const { edges, declarations, ids } = new PolicyCheck(
      repository,
      policy,
    ).keptGraph();
    const used = this.usedNames([...edges, ...declarations]);
    const viaExpect = this.usedThroughExpect(ids, used);
    const entry = new EntryPointSpecification(
      new PolicyRules(policy).entries(),
      entryPoints,
      this.behaviour,
    );
    const testImporters = TestImporters.in(repository);
    const findings: Warning[] = [];

    for (const module of repository.files) {
      if (
        !ids.has(module.path) ||
        used.whole.has(module.path) ||
        entry.isSatisfiedBy(module.path, module.entryPoint)
      ) {
        continue;
      }

      const first = new Map<string, Member>();

      for (const member of module.members) {
        if (member.exported && !first.has(member.name)) {
          first.set(member.name, member);
        }
      }

      const usedHere = used.named.get(module.path) ?? new Set<string>();
      const unused = [...first.keys()]
        .sort(this.compare)
        .filter(
          (name) =>
            !this.isUsed(name, usedHere) && !viaExpect(module.path, name),
        )
        .map((name) => first.get(name) as Member);

      if (unused.length === 0) {
        continue;
      }

      const noun = unused.length === 1 ? "name" : "names";
      const names = unused.map((member) => member.name).join(", ");
      const importers = testImporters.importersOf(module.path);
      const testFiles = new Map<string, string[]>();

      for (const member of unused) {
        const files = importers
          .filter((importer) =>
            this.isUsed(member.name, new Set(importer.names)),
          )
          .map((importer) => importer.file);

        if (files.length > 0) {
          testFiles.set(member.name, files);
        }
      }

      const marked = unused
        .filter((member) => testFiles.has(member.name))
        .map((member) => ({
          name: member.name,
          testFiles: testFiles.get(member.name) as string[],
        }));

      findings.push(
        new Warning({
          id: `unused_exports:${module.path}`,
          kind: "unused_exports",
          principle: "information-hiding",
          summary: `${module.path} exports ${unused.length} ${noun} no other file imports: ${names}${marked.length > 0 ? new TestOnlyNames(marked).clause() : ""}`,
          fixPattern: "narrow-exports",
          files: [module.path],
          members: unused.map((member) => ({
            file: module.path,
            name: member.name,
            ...(module.kind === "source" && member.line !== undefined
              ? {
                  sourceFile: module.path,
                  lines: [member.line, member.line] as [number, number],
                }
              : {}),
            ...(testFiles.has(member.name)
              ? { testFiles: testFiles.get(member.name) }
              : {}),
          })),
        }),
      );
    }

    return findings.sort((a, b) => this.compare(a.id, b.id));
  }

  private usedNames(edges: readonly Dependency[]): UsedNames {
    const named = new Map<string, Set<string>>();
    const whole = new Set<string>();

    for (const edge of edges) {
      if (Library.owns(edge.to) || edge.from === edge.to) {
        continue;
      }

      if (edge.kind === "declares") {
        whole.add(edge.to);
      } else if (edge.kind === "depends") {
        if (edge.names !== undefined && edge.names.length > 0) {
          const held = named.get(edge.to) ?? new Set<string>();

          for (const name of edge.names) {
            held.add(name);
          }

          named.set(edge.to, held);
        } else {
          whole.add(edge.to);
        }
      } else if (edge.toMember !== undefined) {
        const held = named.get(edge.to) ?? new Set<string>();

        held.add(edge.toMember);
        named.set(edge.to, held);
      }
    }

    return { named, whole };
  }

  private isUsed(name: string, used: Set<string>): boolean {
    return used.has(name) || used.has(name.split(".", 1)[0] as string);
  }

  private usedThroughExpect(
    ids: Set<string>,
    { named, whole }: UsedNames,
  ): (id: string, name: string) => boolean {
    const modules = new Map(
      this.repository.files.map((file) => [file.path, file]),
    );
    const called = new Set<string>();

    for (const call of this.repository.calls) {
      if (call.from !== call.to) {
        called.add(call.to);
      }
    }

    const actualNames = new Map<string, Set<string>>();

    for (const file of this.repository.files) {
      if (!ids.has(file.path)) {
        continue;
      }

      for (const expectId of file.actualOf) {
        const held = actualNames.get(expectId) ?? new Set<string>();

        for (const member of file.members) {
          held.add(member.name);
        }

        actualNames.set(expectId, held);
      }
    }

    const through = (id: string, name: string, seen: Set<string>): boolean => {
      if (seen.has(id)) {
        return false;
      }

      seen.add(id);

      for (const expectId of modules.get(id)?.actualOf ?? []) {
        const expectModule = modules.get(expectId);

        if (
          !ids.has(expectId) ||
          !(expectModule?.members ?? []).some((member) => member.name === name)
        ) {
          continue;
        }

        if (
          whole.has(expectId) ||
          this.isUsed(name, named.get(expectId) ?? new Set<string>()) ||
          called.has(`${expectId}::${name}`) ||
          through(expectId, name, seen)
        ) {
          return true;
        }
      }

      return false;
    };

    return (id, name) =>
      (actualNames.get(id)?.has(name) === true &&
        called.has(`${id}::${name}`)) ||
      through(id, name, new Set<string>());
  }

  private compare(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}
