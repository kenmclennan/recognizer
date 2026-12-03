import type { Dependency } from "../../../domain/dependency.js";
import { Neighbours } from "../../../domain/neighbours.js";
import type { Repository } from "../../../domain/repository.js";
import type {
  ShowModule,
  ShownMemberFacts,
  ShownModule,
} from "./show-module.port.js";

export class ShowModuleUseCase implements ShowModule {
  show(
    repository: Repository,
    id: string,
    withPrivate: boolean,
  ): ShownModule | undefined {
    const modules = Neighbours.moduleNames(repository);

    if (!modules.includes(id)) {
      return undefined;
    }

    const counted = repository.dependencies.filter(
      (one: Dependency) => one.countsAsEdge,
    );
    const counts = Neighbours.moduleCounts(
      Neighbours.neighbourSets(counted, new Set(modules)),
      id,
    );
    const members: ShownMemberFacts[] = [];
    let hidden = 0;

    for (const member of repository.file(id)?.members ?? []) {
      if (!member.exported && !withPrivate) {
        hidden += 1;

        continue;
      }

      const fields = (member.fields ?? []).filter(
        (field) => withPrivate || !field.private,
      );
      const methods = (member.methods ?? []).filter(
        (method) => withPrivate || method.private !== true,
      );

      hidden +=
        (member.fields?.length ?? 0) -
        fields.length +
        ((member.methods?.length ?? 0) - methods.length);

      members.push({
        member,
        visibility:
          member.visibility ?? (member.exported ? "public" : "private"),
        fields: member.fields === undefined ? undefined : fields,
        methods: member.methods === undefined ? undefined : methods,
      });
    }

    return {
      kind: repository.file(id)?.kind,
      uses: counts.uses,
      usedBy: counts.usedBy,
      members,
      hidden,
      edges: counted.filter((edge) => edge.from === id),
    };
  }
}
