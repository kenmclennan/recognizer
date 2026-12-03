import { InvalidRequest } from "../../../domain/invalid-request.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  View,
  ViewChange,
} from "../../../domain/visualisation/view.entity.js";
import {
  ViewEdit,
  type ViewMutation,
} from "../../../domain/visualisation/view-edit.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import { ViewRange } from "../../../domain/visualisation/view-range.value-object.js";
import type { SetView, SetViewPorts, SetViewRequest } from "./set-view.port.js";

export class SetViewUseCase implements SetView {
  constructor(private readonly ports: SetViewPorts) {}

  execute(request: SetViewRequest): ViewMutation {
    const { change: changeFlag, description } = request;
    const root = RepositoryRoot.of(request.root);

    if (request.plan && request.noPlan) {
      throw new InvalidRequest(["--plan and --no-plan cannot be combined"]);
    }

    if (request.plan && changeFlag !== undefined && changeFlag !== "none") {
      throw new InvalidRequest([
        "a view is never both a plan and a change view",
      ]);
    }

    if (description !== undefined && description.trim() === "") {
      throw new InvalidRequest(["--description must not be blank"]);
    }

    const change =
      changeFlag !== undefined && changeFlag !== "none"
        ? this.changeOf(root, changeFlag)
        : undefined;
    const name = ViewName.of(request.name);
    const view = this.ports.views.get(root, name);
    const repository = this.ports.freshRepository(root);
    const edit = this.edit(request, change, name, view);

    if (edit.changed()) {
      this.ports.views.write(root, name, edit.after);
    }

    return edit.outcome(repository);
  }

  private changeOf(root: RepositoryRoot, text: string): ViewChange {
    const range = ViewRange.asked(text);

    range.requireKnownIn(root, this.ports.git);

    return range.change();
  }

  private edit(
    request: SetViewRequest,
    change: ViewChange | undefined,
    name: ViewName,
    view: View,
  ): ViewEdit {
    const { change: changeFlag, title, description } = request;
    let migrated = view.migrated();
    const what: string[] = [];

    if (title !== undefined) {
      const trimmed = title.trim();

      if (trimmed === "") {
        migrated = migrated.titled(undefined);
        what.push("removed the title");
      } else {
        migrated = migrated.titled(trimmed);
        what.push("set the title");
      }
    }

    if (description !== undefined) {
      migrated = migrated.described(description);
      what.push("set the description");
    }

    if (request.plan) {
      if (migrated.change !== undefined && changeFlag !== "none") {
        throw new InvalidRequest([
          "a view is never both a plan and a change view",
        ]);
      }

      if (changeFlag === "none") {
        migrated = migrated.withChange(undefined);
      }

      migrated = migrated.asPlan();
      what.push("made it a plan");
    }

    if (request.noPlan && migrated.plan === true) {
      const dropped = migrated.proposedList().length;

      migrated = migrated.withoutPlan();
      what.push(
        `cleared the plan, dropped ${SetViewUseCase.plural(dropped, "proposed change")}`,
      );
    }

    if (changeFlag !== undefined && !request.plan) {
      if (change !== undefined && migrated.plan === true) {
        throw new InvalidRequest([
          "a view is never both a plan and a change view",
        ]);
      }

      if (change === undefined) {
        migrated = migrated.withChange(undefined);
        what.push("removed the range");
      } else {
        migrated = migrated.withChange(change);
        what.push(`set the range to ${ViewRange.of(change).text()}`);
      }
    }

    return new ViewEdit(name, view, migrated, what.join(", "));
  }

  private static plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? "" : "s"}`;
  }
}
