import type { Repository } from "../repository.js";
import type { View } from "./view.entity.js";
import type { ViewName } from "./view-name.value-object.js";

export interface ViewMutation {
  readonly view: string;
  readonly changed: boolean;
  readonly steps: number;
  readonly modules: number;
  readonly what: string;
}

export class ViewEdit {
  constructor(
    readonly name: ViewName,
    private readonly before: View,
    readonly after: View,
    private readonly what: string,
  ) {}

  changed(): boolean {
    return !this.after.sameContent(this.before);
  }

  outcome(repository: Repository): ViewMutation {
    return {
      view: this.name.value,
      changed: this.changed(),
      steps: this.after.steps.length,
      modules: this.after.resolve(repository).modules.length,
      what: this.what,
    };
  }
}
