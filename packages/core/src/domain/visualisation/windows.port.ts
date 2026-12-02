export interface WindowState {
  readonly id: string;
  readonly folder: string;
  readonly modules: string[];
  readonly folded: string[];
  readonly focus: string | null;
}

export interface Windows {
  stateOf(id: string): WindowState;
}
