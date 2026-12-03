import { Repository } from "../../../domain/repository.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ViewRange } from "../../../domain/visualisation/view-range.value-object.js";
import type {
  ListViews,
  ListViewsPorts,
  ListViewsRequest,
  ViewListing,
} from "./list-views.port.js";

export class ListViewsUseCase implements ListViews {
  constructor(private readonly ports: ListViewsPorts) {}

  execute(request: ListViewsRequest): ViewListing[] {
    const root = RepositoryRoot.of(request.root);
    const listed = this.ports.views.names(root);
    const repository =
      listed.length === 0 ? Repository.empty : this.ports.freshRepository(root);

    return listed.map((name): ViewListing => {
      const read = this.ports.views.read(root, name);

      if (!read.ok) {
        return { name: name.value, error: read.messages.join("; ") };
      }

      const { view } = read;
      const facts =
        view.change === undefined
          ? null
          : ViewRange.of(view.change).facts(root, this.ports.git);

      return {
        name: name.value,
        ...(view.title === undefined ? {} : { title: view.title }),
        description: view.description,
        commit: view.commit,
        steps: view.steps.length,
        ...(view.change === undefined ? {} : { change: view.change }),
        ...(view.plan === true ? { plan: true as const } : {}),
        stale: view.staleReasons(view.resolve(repository).unresolved, facts),
      };
    });
  }
}
