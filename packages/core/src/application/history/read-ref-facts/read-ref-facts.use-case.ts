import type { Git } from "../../../domain/shared/git.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { LimiterService } from "../../services/limiter.service.js";
import type { ReadRefFacts, RefFacts } from "./read-ref-facts.port.js";

export interface ReadRefFactsPorts {
  readonly git: Git;
  readonly limiter: LimiterService;
}

export class ReadRefFactsUseCase implements ReadRefFacts {
  static readonly REF_LIMIT = 100;
  static readonly CHANGES_LIMIT = 2000;

  constructor(private readonly ports: ReadRefFactsPorts) {}

  async execute(
    root: RepositoryRoot,
    refs: readonly string[],
    changesLimit: number = ReadRefFactsUseCase.CHANGES_LIMIT,
  ): Promise<RefFacts[]> {
    const base = this.ports.git.defaultRef(root);
    const facts: RefFacts[] = [];

    for (const ref of refs.slice(0, ReadRefFactsUseCase.REF_LIMIT)) {
      facts.push(
        base === null
          ? ReadRefFactsUseCase.empty(ref)
          : await this.factsFor(root, base, ref, changesLimit),
      );
    }

    return facts;
  }

  private static empty(ref: string): RefFacts {
    return { ref, mergeBase: null, behind: null, ahead: null, changes: null };
  }

  private async factsFor(
    root: RepositoryRoot,
    base: string,
    ref: string,
    limit: number,
  ): Promise<RefFacts> {
    const { git, limiter } = this.ports;
    const resolved = await limiter.run(async () => git.resolveRef(root, ref));

    if (resolved === null) {
      return ReadRefFactsUseCase.empty(ref);
    }

    const mergeBase = await limiter.run(() => git.mergeBase(root, base, ref));
    const counts = await limiter.run(() => git.aheadBehind(root, base, ref));
    const diff = await limiter.run(() => git.diffRefs(root, base, ref));

    return {
      ref,
      mergeBase,
      behind: counts?.behind ?? null,
      ahead: counts?.ahead ?? null,
      changes: diff !== null && diff.length <= limit ? diff : null,
    };
  }
}
