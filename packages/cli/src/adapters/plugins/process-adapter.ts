import type {
  KnownManifest,
  PluginLimits,
  ProcessControl,
  RepositoryRoot,
} from "@recognizer/core";
import type { Io } from "../../cli.js";
import { createPluginLimits } from "../../plugin-run.js";
import { processScope } from "../../stop-scope.js";

export class ProcessAdapter implements ProcessControl {
  constructor(
    private readonly io: Io,
    private readonly plugins: () => readonly KnownManifest[],
  ) {}

  limits(repository: RepositoryRoot): PluginLimits {
    const root = repository.value;

    return createPluginLimits(
      this.io,
      root,
      undefined,
      this.plugins(),
    ) as unknown as PluginLimits;
  }

  stopAll(): Promise<void> {
    return (this.io.scope ?? processScope).stop();
  }
}
