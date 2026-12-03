import type { FindDescriberGapsInput } from "../../../domain/describing/describe-files.value-object.js";
import type { Describer } from "../../../domain/describing/describer.port.js";
import { DescriberCheck } from "../../../domain/describing/describer-check.value-object.js";
import {
  type DescriberRef,
  NONE_REGISTERED,
} from "../../../domain/describing/describer-ref.value-object.js";
import { NO_RUN_LINE } from "../../../domain/plugins/sensor-command.value-object.js";
import {
  type Gap,
  InstallAdvice,
  OutsideFix,
} from "../../../domain/sensing/gap.value-object.js";
import type { FindDescriberGaps } from "./find-describer-gaps.port.js";

export class FindDescriberGapsUseCase implements FindDescriberGaps {
  constructor(private readonly describer: Pick<Describer, "probe">) {}

  find(input: FindDescriberGapsInput): Gap[] {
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
          fix: new OutsideFix(unreadable),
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
          fix: new OutsideFix(NONE_REGISTERED),
        },
      ];
    }

    const gap = this.argumentsGap(input, describer);

    return gap === null ? [] : [gap];
  }

  private argumentsGap(
    input: FindDescriberGapsInput,
    describer: DescriberRef,
  ): Gap | null {
    const check = new DescriberCheck(describer.command).probe(
      (program, args, cwd) => this.describer.probe(program, args, cwd),
      input.root,
    );

    if (check.kind === "passed") {
      return null;
    }

    if (check.kind === "no-run") {
      return {
        id: "describe:arguments",
        line: NO_RUN_LINE,
        needs: ["describe"],
        fix: new InstallAdvice(input.install).fixFor(
          describer.command[0] as string,
        ),
      };
    }

    return {
      id: "describe:arguments",
      line: "the describer rejects the arguments the scan passes",
      needs: ["describe"],
      fix: new InstallAdvice(input.install).fixFor(check.words[0] as string),
    };
  }
}
