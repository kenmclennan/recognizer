import type { Dependency } from "../../../domain/dependency.js";
import type { FileKind } from "../../../domain/file.js";
import type { Field, Member, Method } from "../../../domain/member.js";
import type { Repository } from "../../../domain/repository.js";

export interface ShownMemberFacts {
  member: Member;
  visibility: string;
  fields: Field[] | undefined;
  methods: Method[] | undefined;
}

export interface ShownModule {
  kind: FileKind | undefined;
  uses: number;
  usedBy: number;
  members: ShownMemberFacts[];
  hidden: number;
  edges: Dependency[];
}

export interface ShowModule {
  show(
    repository: Repository,
    id: string,
    withPrivate: boolean,
  ): ShownModule | undefined;
}
