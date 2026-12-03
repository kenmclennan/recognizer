import { NO_STATES, type ResponsibilityRead } from "./responsibility-model";

export type ResponsibilitiesPort = {
  read(modules: string[]): Promise<ResponsibilityRead>;
  onChanged(run: () => void): () => void;
};

export class InertResponsibilities implements ResponsibilitiesPort {
  async read(): Promise<ResponsibilityRead> {
    return NO_STATES;
  }

  onChanged(): () => void {
    return () => {};
  }
}
