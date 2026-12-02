import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { Repository } from "../../../domain/repository.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ScanContents } from "../../../domain/visualisation/scan-contents.specification.js";
import {
  View,
  type ViewStep,
} from "../../../domain/visualisation/view.entity.js";
import {
  ViewEdit,
  type ViewMutation,
} from "../../../domain/visualisation/view-edit.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import type {
  RuleView,
  RuleViewPorts,
  RuleViewRequest,
} from "./rule-view.port.js";

export class RuleViewUseCase implements RuleView {
  constructor(private readonly ports: RuleViewPorts) {}

  execute(request: RuleViewRequest): ViewMutation {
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
    request: RuleViewRequest,
    name: ViewName,
    view: View,
    repository: Repository,
  ): ViewEdit {
    const contents = new ScanContents(repository);
    const given = {
      folder: request.folder,
      uses: request.uses,
      "used-by": request.usedBy,
    };
    const relations = (["folder", "uses", "used-by"] as const).filter(
      (relation) => given[relation] !== undefined,
    );

    if (relations.length !== 1) {
      throw new InvalidRequest([
        "exactly one of --folder, --uses or --used-by is required",
        `usage: ${request.usage}`,
      ]);
    }

    const relation = relations[0] as "folder" | "uses" | "used-by";
    const within =
      request.within === undefined ? undefined : View.folderOf(request.within);

    if (relation === "folder" && within !== undefined) {
      throw new InvalidRequest(["--within does not apply to --folder"]);
    }

    let step: ViewStep;

    if (relation === "folder") {
      const of = View.folderOf(given.folder as string);

      contents.requireFolder(of);
      step = { kind: "rule", relation, of };
    } else {
      const of = given[relation] as string;

      contents.requireModules([of]);

      if (within !== undefined) {
        contents.requireFolder(within);
      }

      step = {
        kind: "rule",
        relation,
        of,
        ...(within === undefined ? {} : { within }),
      };
    }

    return new ViewEdit(
      name,
      view,
      view.withStep(step),
      `added ${View.describeStep(step)}`,
    );
  }
}
