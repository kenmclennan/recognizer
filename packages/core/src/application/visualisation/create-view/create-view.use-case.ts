import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { Repository } from "../../../domain/repository.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { ScanContents } from "../../../domain/visualisation/scan-contents.specification.js";
import {
  View,
  type ViewChange,
  type ViewStep,
} from "../../../domain/visualisation/view.entity.js";
import type { ViewMutation } from "../../../domain/visualisation/view-edit.value-object.js";
import { ViewName } from "../../../domain/visualisation/view-name.value-object.js";
import { ViewRange } from "../../../domain/visualisation/view-range.value-object.js";
import type {
  CreateView,
  CreateViewPorts,
  CreateViewRequest,
} from "./create-view.port.js";

export class CreateViewUseCase implements CreateView {
  constructor(private readonly ports: CreateViewPorts) {}

  execute(request: CreateViewRequest): ViewMutation {
    const name = ViewName.of(request.name);
    const root = RepositoryRoot.of(request.root);
    const { description } = request;

    if (description === undefined || description.trim() === "") {
      throw new InvalidRequest([
        "--description is required and must not be blank",
      ]);
    }

    if (this.ports.views.exists(root, name)) {
      throw new InvalidRequest([`view already exists: ${name.value}`]);
    }

    if (request.plan && request.change !== undefined) {
      throw new InvalidRequest(["a plan has no change range"]);
    }

    const change: ViewChange | undefined =
      request.change === undefined
        ? undefined
        : this.changeOf(root, request.change);
    const fromWindow =
      request.fromWindow === undefined
        ? null
        : this.windowSteps(root, request.fromWindow);
    const view = View.of({
      schema_version: 4,
      description,
      commit: this.ports.git.commit(root),
      ...(change === undefined ? {} : { change }),
      ...(request.plan ? { plan: true as const } : {}),
      steps: fromWindow?.steps ?? [],
    });

    this.ports.views.write(root, name, view);

    const modules = fromWindow
      ? view.resolve(fromWindow.repository).modules.length
      : 0;

    return {
      view: name.value,
      changed: true,
      steps: view.steps.length,
      modules,
      what: "created",
    };
  }

  private changeOf(root: RepositoryRoot, text: string): ViewChange {
    const range = ViewRange.asked(text);

    range.requireKnownIn(root, this.ports.git);

    return range.change();
  }

  private windowSteps(
    root: RepositoryRoot,
    id: string,
  ): { steps: ViewStep[]; repository: Repository } {
    const state = this.ports.windows.stateOf(id);

    if (View.folderOf(state.folder) !== View.folderOf(root.value)) {
      throw new InvalidRequest([
        `${state.id} shows ${state.folder}, not ${root.value}`,
      ]);
    }

    const repository = this.ports.freshRepository(root);

    new ScanContents(repository).requireModules(state.modules);

    return {
      steps: [
        ...[...state.modules]
          .sort(CreateViewUseCase.byText)
          .map((module) => ({ kind: "pick" as const, module })),
        ...[...state.folded]
          .sort(CreateViewUseCase.byText)
          .map((folder) => ({ kind: "fold" as const, folder })),
        ...(state.focus === null
          ? []
          : [{ kind: "focus" as const, folder: state.focus }]),
      ],
      repository,
    };
  }

  private static byText(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}
