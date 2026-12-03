import { RequestRefused } from "../../../domain/request-refused.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import { ViewRange } from "../../../domain/visualisation/view-range.value-object.js";
import type {
  DiffView,
  DiffViewPorts,
  DiffViewRequest,
  ViewDiffed,
} from "./diff-view.port.js";

export class DiffViewUseCase implements DiffView {
  constructor(private readonly ports: DiffViewPorts) {}

  execute(request: DiffViewRequest): ViewDiffed {
    const name = ViewName.of(request.name);
    const root = RepositoryRoot.of(request.root);
    const view = this.ports.views.get(root, name);

    if (view.change === undefined) {
      throw new RequestRefused([`view ${name.value} is not a change view`]);
    }

    const range = ViewRange.of(view.change);
    const facts = range.facts(root, this.ports.git);

    if (facts.headCommit === null) {
      throw new RequestRefused([
        `head ${view.change.head} is not in the repository`,
      ]);
    }

    if (facts.baseCommit === null) {
      throw new RequestRefused([
        `base ${view.change.base} is not in the repository`,
      ]);
    }

    const repository = this.ports.freshRepository(root);
    const base =
      repository.extractions.length > 0 &&
      repository.extractions.every(
        (extraction) => extraction.commit === facts.baseCommit,
      )
        ? repository
        : null;
    const marks = this.ports.changes.marks(root, view.change, repository, base);

    if (marks === null) {
      throw new RequestRefused(["git could not diff the range"]);
    }

    return {
      view: name.value,
      range: range.text(),
      baseCommit: facts.baseCommit,
      headCommit: facts.headCommit,
      modules: marks.files,
      unmatched: marks.unmatched,
    };
  }
}
