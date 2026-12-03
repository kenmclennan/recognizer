import { InvalidRequest } from "../../../domain/invalid-request.js";
import { Neighbours } from "../../../domain/neighbours.js";
import type { Repository } from "../../../domain/repository.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ProposedChange } from "../../../domain/visualisation/proposed-change.value-object.js";
import { ScanContents } from "../../../domain/visualisation/scan-contents.specification.js";
import type {
  View,
  ViewProposedChange,
} from "../../../domain/visualisation/view.entity.js";
import {
  ViewEdit,
  type ViewMutation,
} from "../../../domain/visualisation/view-edit.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import type {
  AddToView,
  AddToViewPorts,
  AddToViewRequest,
} from "./add-to-view.port.js";

export class AddToViewUseCase implements AddToView {
  constructor(private readonly ports: AddToViewPorts) {}

  execute(request: AddToViewRequest): ViewMutation {
    const root = RepositoryRoot.of(request.root);
    const name = ViewName.of(request.name);
    const view = this.ports.views.get(root, name);
    const repository = this.ports.freshRepository(root);
    const edit = this.edit(request, name, view, repository);

    if (edit.changed()) {
      this.ports.views.write(root, name, edit.after);
    }

    return edit.outcome(repository);
  }

  private edit(
    request: AddToViewRequest,
    name: ViewName,
    view: View,
    repository: Repository,
  ): ViewEdit {
    const paths = [...new Set(request.paths)];
    const kindFlag = request.change;
    const fromFlag = request.from;
    const contents = new ScanContents(repository);

    if (kindFlag === undefined && fromFlag !== undefined) {
      throw new InvalidRequest(["--from needs --change"]);
    }

    let entries: ViewProposedChange[] = [];

    if (kindFlag !== undefined) {
      view.requirePlan("--change");

      if (fromFlag !== undefined && paths.length !== 1) {
        throw new InvalidRequest(["--from takes exactly one file"]);
      }

      entries = paths.map(
        (path) => ProposedChange.of(kindFlag, path, fromFlag).entry,
      );

      for (const entry of entries) {
        if (entry.member === undefined) {
          view.requireNoMemberEntries(entry);
          contents.requireScanFor(entry);
        } else {
          view.requireMemberTarget(repository, entry);
        }
      }
    } else {
      if (paths.some((path) => path.includes("#"))) {
        throw new InvalidRequest([
          "a member reference needs --change new, changes or removed",
        ]);
      }

      contents.requireModules(paths);
    }

    const known = new Set(Neighbours.moduleNames(repository));
    const targets = entries.length === 0 ? paths : entries.map((e) => e.module);
    const toPick =
      entries.length === 0
        ? paths
        : [...new Set(targets)].filter((p) => known.has(p));
    const picked = view.picking(toPick, targets);
    let next = picked.view;

    for (const entry of entries) {
      next = next.withProposed(entry, entry.module, entry.member);
    }

    return new ViewEdit(
      name,
      view,
      next,
      entries.length === 0
        ? `added ${AddToViewUseCase.plural(picked.added, "pick")}`
        : `added ${AddToViewUseCase.plural(picked.added, "pick")}, set ${AddToViewUseCase.plural(entries.length, "proposed change")}`,
    );
  }

  private static plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
  }
}
