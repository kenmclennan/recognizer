import { SensorCommand } from "../plugins/sensor-command.value-object.js";
import type { RepositoryRoot } from "../shared/repository-root.value-object.js";

export type DescriberCheckResult =
  | { readonly kind: "no-run" }
  | { readonly kind: "passed" }
  | {
      readonly kind: "failed";
      readonly program: string;
      readonly words: string[];
      readonly started: boolean;
      readonly status: number | null;
    };

export type DescriberProbe = (
  program: string,
  args: string[],
  cwd: RepositoryRoot,
) => { started: boolean; status: number | null };

export class DescriberCheck {
  constructor(readonly command: readonly string[]) {}

  probe(run: DescriberProbe, root: RepositoryRoot): DescriberCheckResult {
    const split = new SensorCommand(this.command).splitAtRun();

    if (split === null) {
      return { kind: "no-run" };
    }

    const words = split.prefix.map((item) =>
      item.split("{repository}").join(root.value),
    );
    const program = words[0] as string;
    const result = run(program, [...words.slice(1), "check"], root);

    return result.started && result.status === 0
      ? { kind: "passed" }
      : {
          kind: "failed",
          program,
          words,
          started: result.started,
          status: result.status,
        };
  }
}
