import { type Dependency, Library } from "../../dependency.js";
import type { File } from "../../file.js";
import type { Member } from "../../member.js";
import type { Repository } from "../../repository.js";
import type { FindingMember } from "../finding.entity.js";
import type { LanguageBehaviour } from "../language-behaviour.value-object.js";
import { PolicyCheck } from "../policy-check.value-object.js";
import type { PolicyRule } from "../policy-rule.value-object.js";
import { Warning } from "../warning.entity.js";

interface PrivateUse {
  readonly names: Map<string, Member | undefined>;
  readonly lines: Set<number>;
}

export class PrivateImportFindings {
  constructor(
    private readonly repository: Repository,
    private readonly policy: readonly PolicyRule[] | null,
    private readonly behaviour: LanguageBehaviour,
  ) {}

  warnings(): Warning[] {
    const byImporter = this.privateUses();
    const findings: Warning[] = [];

    for (const [importer, owners] of byImporter) {
      findings.push(this.warningFor(importer, owners));
    }

    return findings.sort((a, b) => this.compare(a.id, b.id));
  }

  private privateUses(): Map<string, Map<string, PrivateUse>> {
    const { edges } = new PolicyCheck(this.repository, this.policy).keptGraph();
    const modules = new Map(
      this.repository.files.map((file) => [file.path, file]),
    );
    const byImporter = new Map<string, Map<string, PrivateUse>>();

    for (const edge of edges) {
      const privateNames = this.privateNamesOf(edge, modules);

      if (privateNames.size === 0) {
        continue;
      }

      const owners = byImporter.get(edge.from) ?? new Map<string, PrivateUse>();
      const entry = owners.get(edge.to) ?? {
        names: new Map(),
        lines: new Set<number>(),
      };

      for (const [name, member] of privateNames) {
        entry.names.set(name, member);
      }

      entry.lines.add(edge.line);
      owners.set(edge.to, entry);
      byImporter.set(edge.from, owners);
    }

    return byImporter;
  }

  private privateNamesOf(
    edge: Dependency,
    modules: ReadonlyMap<string, File>,
  ): Map<string, Member> {
    const privateNames = new Map<string, Member>();
    const importedNames =
      edge.kind === "depends"
        ? edge.names
        : (edge.kind === "inherits" || edge.kind === "implements") &&
            edge.toMember !== undefined
          ? [edge.toMember]
          : undefined;

    if (
      importedNames === undefined ||
      edge.from === edge.to ||
      Library.owns(edge.to) ||
      this.behaviour.isTestFile(edge.from)
    ) {
      return privateNames;
    }

    const importer = modules.get(edge.from);
    const owner = modules.get(edge.to);

    if (
      importer === undefined ||
      owner === undefined ||
      !this.behaviour.checksPrivateImports(importer.language) ||
      !this.behaviour.checksPrivateImports(owner.language) ||
      owner.members.length === 0
    ) {
      return privateNames;
    }

    for (const name of importedNames) {
      const member = owner.members.find((candidate) => candidate.name === name);

      if (member !== undefined && member.exported === false) {
        privateNames.set(name, member);
      }
    }

    return privateNames;
  }

  private warningFor(
    importer: string,
    owners: Map<string, PrivateUse>,
  ): Warning {
    const ownerIds = [...owners.keys()].sort(this.compare);
    const members: FindingMember[] = [];
    let count = 0;

    for (const ownerId of ownerIds) {
      const entry = owners.get(ownerId) as PrivateUse;

      for (const name of [...entry.names.keys()].sort(this.compare)) {
        const member = entry.names.get(name);

        count += 1;
        members.push({
          file: ownerId,
          name,
          ...(member?.line !== undefined
            ? {
                sourceFile: ownerId,
                lines: [member.line, member.line] as [number, number],
              }
            : {}),
        });
      }
    }

    const first = ownerIds.slice(0, 3).join(", ");
    const more = ownerIds.length > 3 ? ` and ${ownerIds.length - 3} more` : "";

    return new Warning({
      id: `private_imports:${importer}`,
      kind: "private_imports",
      principle: "information-hiding",
      summary: `${importer} imports ${count} private ${count === 1 ? "name" : "names"} from ${ownerIds.length} ${ownerIds.length === 1 ? "file" : "files"} (${first}${more})`,
      files: [importer],
      members,
      dependencies: ownerIds.map((ownerId) => ({
        from: importer,
        to: ownerId,
        kind: "depends",
        lines: [...(owners.get(ownerId)?.lines ?? [])].sort((a, b) => a - b),
      })),
    });
  }

  private compare(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}
