import { type Gap, installFix, outside } from "../../domain/gap.js";
import { NO_DESCRIBER_REGISTERED } from "../../domain/plugins/requested-sensors.value-object.js";
import { NO_RUN_LINE } from "../../domain/plugins/sensor-command.value-object.js";
import { RepositoryRoot } from "../../domain/shared/repository-root.value-object.js";
import { ProbeDescriberCheckUseCase } from "../plugins/probe-describer-check/probe-describer-check.use-case.js";
import type { DescribingPorts } from "./internal/describing-ports.js";
import type { LocatedDescriber } from "./ports/describer.js";
import type { DescriberRef } from "./ports/describer-ref.js";

export interface FindDescriberGapsInput {
  root: string;
  describe: boolean;
  located: LocatedDescriber;
  install: Record<string, string>;
}

function argumentsGap(
  ports: DescribingPorts,
  input: FindDescriberGapsInput,
  describer: DescriberRef,
): Gap | null {
  const check = new ProbeDescriberCheckUseCase((program, args, cwd) =>
    ports.describer.probe(program, args, cwd),
  ).probe(RepositoryRoot.of(input.root), describer.command);

  if (check.kind === "passed") {
    return null;
  }

  if (check.kind === "no-run") {
    return {
      id: "describe:arguments",
      line: NO_RUN_LINE,
      needs: ["describe"],
      fix: installFix(input.install, describer.command[0] as string),
    };
  }

  const filled = check.words;
  return {
    id: "describe:arguments",
    line: "the describer rejects the arguments the scan passes",
    needs: ["describe"],
    fix: installFix(input.install, filled[0] as string),
  };
}

export function findDescriberGaps(
  ports: DescribingPorts,
  input: FindDescriberGapsInput,
): Gap[] {
  if (!input.describe) {
    return [];
  }

  const { unreadable } = input.located;

  if (unreadable !== undefined) {
    return [
      {
        id: "describe:unreadable",
        line: "the describer's manifest cannot be read",
        needs: ["describe"],
        fix: outside(unreadable),
      },
    ];
  }

  const describer = input.located.describer;

  if (describer === null) {
    return [
      {
        id: "describe:missing",
        line: "no describer is registered",
        needs: ["describe"],
        fix: outside(NO_DESCRIBER_REGISTERED),
      },
    ];
  }

  const gap = argumentsGap(ports, input, describer);

  return gap === null ? [] : [gap];
}
