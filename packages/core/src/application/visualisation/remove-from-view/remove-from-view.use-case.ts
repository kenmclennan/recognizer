import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { Repository } from "../../../domain/repository.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { View } from "../../../domain/visualisation/view.entity.js";
import {
  ViewEdit,
  type ViewMutation,
} from "../../../domain/visualisation/view-edit.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import type {
  RemoveFromView,
  RemoveFromViewPorts,
  RemoveFromViewRequest,
} from "./remove-from-view.port.js";

export class RemoveFromViewUseCase implements RemoveFromView {
  private static readonly RELATIONS = ["folder", "uses", "used-by"];

  constructor(private readonly ports: RemoveFromViewPorts) {}

  execute(request: RemoveFromViewRequest): ViewMutation {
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
    request: RemoveFromViewRequest,
    name: ViewName,
    view: View,
    repository: Repository,
  ): ViewEdit {
    const path = request.path;
    const chosen = [
      request.fold,
      request.focus,
      request.rule !== undefined,
    ].filter(Boolean).length;

    if (chosen > 1) {
      throw new InvalidRequest([
        "use at most one of --fold, --focus and --rule",
      ]);
    }

    if (request.within !== undefined && request.rule === undefined) {
      throw new InvalidRequest(["--within needs --rule"]);
    }

    if (request.fold || request.focus) {
      const kind = request.fold ? "fold" : "focus";
      const folder = View.folderOf(path);
      const kept = view.withoutFolderStep(kind, folder);

      if (kept === null) {
        throw new InvalidRequest([`no ${kind} step for ${folder}`]);
      }

      return new ViewEdit(name, view, kept, `removed ${kind} ${folder}`);
    }

    if (request.rule !== undefined) {
      return RemoveFromViewUseCase.withoutRule(
        name,
        view,
        request.rule,
        path,
        request.within,
      );
    }

    const split = path.includes("#") ? View.splitMemberReference(path) : null;

    if (path.includes("#") && split === null) {
      throw new InvalidRequest([`not a member reference: ${path}`]);
    }

    if (split !== null) {
      if (
        !view
          .memberProposed()
          .some((e) => e.module === split.module && e.member === split.member)
      ) {
        throw new InvalidRequest([`no proposed change on ${path}`]);
      }

      return new ViewEdit(
        name,
        view,
        view.withProposed(null, split.module, split.member),
        `removed the proposed change on ${path}`,
      );
    }

    const before = view.resolve(repository);

    if (before.planned.includes(path)) {
      const { view: dropped, dropped: count } = view.withoutMemberEntries(path);

      return new ViewEdit(
        name,
        view,
        dropped.withProposed(null, path),
        `removed the planned file ${path}${count > 0 ? `, dropped ${RemoveFromViewUseCase.plural(count, "member entry")}` : ""}`,
      );
    }

    if (!before.modules.includes(path)) {
      throw new InvalidRequest([`${path} is not on the view`]);
    }

    const { view: stripped, dropped } = view
      .takenOff(path, repository)
      .withoutMemberEntries(path);

    return new ViewEdit(
      name,
      view,
      stripped.withProposed(null, path),
      `took ${path} off${dropped > 0 ? `, dropped ${RemoveFromViewUseCase.plural(dropped, "member entry")}` : ""}`,
    );
  }

  private static withoutRule(
    name: ViewName,
    view: View,
    relation: string,
    path: string,
    rawWithin: string | undefined,
  ): ViewEdit {
    if (!RemoveFromViewUseCase.RELATIONS.includes(relation)) {
      throw new InvalidRequest([
        `--rule takes ${RemoveFromViewUseCase.RELATIONS.join(", ")}, not ${relation}`,
      ]);
    }

    const of = relation === "folder" ? View.folderOf(path) : path;
    const within =
      rawWithin === undefined ? undefined : View.folderOf(rawWithin);
    const kept = view.withoutRule(relation, of, within);

    if (kept === null) {
      throw new InvalidRequest([`no ${relation} rule for ${of}`]);
    }

    return new ViewEdit(name, view, kept, `removed rule ${relation} ${of}`);
  }

  private static plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
  }
}
