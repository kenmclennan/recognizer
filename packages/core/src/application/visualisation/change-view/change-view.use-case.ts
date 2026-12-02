import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { Repository } from "../../../domain/repository.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ProposedChange } from "../../../domain/visualisation/proposed-change.value-object.js";
import { ScanContents } from "../../../domain/visualisation/scan-contents.specification.js";
import { View } from "../../../domain/visualisation/view.entity.js";
import {
  ViewEdit,
  type ViewMutation,
} from "../../../domain/visualisation/view-edit.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import type {
  ChangeView,
  ChangeViewPorts,
  ChangeViewRequest,
} from "./change-view.port.js";

export class ChangeViewUseCase implements ChangeView {
  constructor(private readonly ports: ChangeViewPorts) {}

  execute(request: ChangeViewRequest): ViewMutation {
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
    request: ChangeViewRequest,
    name: ViewName,
    view: View,
    repository: Repository,
  ): ViewEdit {
    const target = request.target;
    const kindText = request.kind;
    const clearing = request.clear;

    view.requirePlan("views change");

    if (clearing === (kindText !== undefined)) {
      throw new InvalidRequest([`usage: ${request.usage}`]);
    }

    if (target.includes("#")) {
      const split = View.splitMemberReference(target);

      if (split === null) {
        throw new InvalidRequest([`not a member reference: ${target}`]);
      }

      if (clearing) {
        if (
          !view
            .memberProposed()
            .some((e) => e.module === split.module && e.member === split.member)
        ) {
          throw new InvalidRequest([`no proposed change on ${target}`]);
        }

        return new ViewEdit(
          name,
          view,
          view.withProposed(null, split.module, split.member),
          `cleared the proposed change on ${target}`,
        );
      }

      const memberEntry = ProposedChange.ofMember(
        kindText as string,
        target,
        request.from,
      ).entry;

      view.requireMemberTarget(repository, memberEntry);

      return new ViewEdit(
        name,
        view,
        view.withProposed(memberEntry, split.module, split.member),
        `set the proposed change on ${target} to ${memberEntry.kind}`,
      );
    }

    const module = target;
    const resolved = view.resolve(repository);
    const planned = resolved.planned.includes(module);

    if (!planned && !resolved.modules.includes(module)) {
      throw new InvalidRequest([`${module} is not on the view`]);
    }

    if (clearing) {
      if (planned) {
        throw new InvalidRequest([
          `${module} is planned; remove it with views remove`,
        ]);
      }

      if (!view.proposedList().some((entry) => entry.module === module)) {
        throw new InvalidRequest([`no proposed change on ${module}`]);
      }

      return new ViewEdit(
        name,
        view,
        view.withProposed(null, module),
        `cleared the proposed change on ${module}`,
      );
    }

    const entry = ProposedChange.ofModule(
      kindText as string,
      module,
      request.from,
    ).entry;

    view.requireNoMemberEntries(entry);
    new ScanContents(repository).requireScanFor(entry);

    return new ViewEdit(
      name,
      view,
      view.withProposed(entry, module),
      `set the proposed change on ${module} to ${entry.kind}`,
    );
  }
}
