import { InvalidRequest } from "../../../domain/invalid-request.js";
import { Neighbours } from "../../../domain/neighbours.js";
import type { Repository } from "../../../domain/repository.js";
import { CommitId } from "../../../domain/shared/commit-id.value-object.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { View } from "../../../domain/visualisation/view.entity.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import { ViewRange } from "../../../domain/visualisation/view-range.value-object.js";
import type {
  CheckedStep,
  CheckedView,
  CheckViews,
  CheckViewsPorts,
  CheckViewsRequest,
} from "./check-views.port.js";

export class CheckViewsUseCase implements CheckViews {
  constructor(private readonly ports: CheckViewsPorts) {}

  execute(request: CheckViewsRequest): CheckedView[] {
    const root = RepositoryRoot.of(request.root);
    const existing = this.ports.views.names(root);
    const requested = request.name;
    const names = requested === undefined ? existing : [ViewName.of(requested)];

    if (
      requested !== undefined &&
      !existing.some((name) => name.value === requested)
    ) {
      throw new InvalidRequest([`no such view: ${requested}`]);
    }

    if (names.length === 0) {
      return [];
    }

    const repository = this.ports.freshRepository(root);
    const known = new Set(Neighbours.moduleNames(repository));
    const renameCache = new Map<string, ReadonlyMap<string, string>>();
    const renamesSince = (commit: string): ReadonlyMap<string, string> => {
      const cached = renameCache.get(commit);

      if (cached !== undefined) {
        return cached;
      }

      const id = CommitId.parse(commit);
      const renames =
        id === null
          ? new Map<string, string>()
          : this.ports.git.renamesSince(root, id);

      renameCache.set(commit, renames);

      return renames;
    };
    const annotate = (current: View): CheckedStep[] =>
      current.resolve(repository).unresolved.map((u) => {
        const renamed =
          u.kind === "pick" && current.commit !== null
            ? renamesSince(current.commit).get(u.path)
            : undefined;

        return {
          ...u,
          renamedTo:
            renamed !== undefined && known.has(renamed) ? renamed : null,
        };
      });

    return names.map((name) =>
      this.check(root, name, repository, request.fix, annotate),
    );
  }

  private check(
    root: RepositoryRoot,
    name: ViewName,
    repository: Repository,
    fix: boolean,
    annotate: (view: View) => CheckedStep[],
  ): CheckedView {
    const read = this.ports.views.read(root, name);

    if (!read.ok) {
      return {
        name: name.value,
        ok: false,
        error: read.messages.join("; "),
        unresolved: [],
        fixed: [],
        warnings: [],
        stale: [],
      };
    }

    let view = read.view;
    const warnings = [
      ...view.noteWarnings(),
      ...view.proposedWarnings(view.resolve(repository), repository),
    ];
    let unresolved = annotate(view);
    let fixed: CheckedView["fixed"] = [];

    if (fix && unresolved.some((u) => u.renamedTo !== null)) {
      const renamed = view.withRenamedPicks(
        new Map(
          unresolved
            .filter((u) => u.renamedTo !== null)
            .map((u) => [u.step, u.renamedTo as string]),
        ),
      );

      view = renamed.view;
      fixed = renamed.fixed;
      this.ports.views.write(root, name, view);
      unresolved = annotate(view);
    }

    const facts =
      view.change === undefined
        ? null
        : ViewRange.of(view.change).facts(root, this.ports.git);

    return {
      name: name.value,
      ok: unresolved.length === 0,
      unresolved,
      fixed,
      warnings,
      stale: view.staleReasons(view.resolve(repository).unresolved, facts),
    };
  }
}
