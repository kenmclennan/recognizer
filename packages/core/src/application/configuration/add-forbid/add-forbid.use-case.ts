import type { PolicyEditPorts } from "../../../domain/configuration/configuration-ports.port.js";
import { PolicyEdit } from "../../../domain/configuration/policy-edit.value-object.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import type {
  AddForbid,
  AddForbidOutcome,
  AddForbidRequest,
} from "./add-forbid.port.js";

export class AddForbidUseCase implements AddForbid {
  constructor(private readonly ports: PolicyEditPorts) {}

  private static sameGlobs(value: unknown, globs: string[]): boolean {
    const items = Array.isArray(value) ? value : [value];

    return (
      items.length === globs.length &&
      items.every((item, at) => item === globs[at])
    );
  }

  execute({ root, from, to }: AddForbidRequest): AddForbidOutcome {
    const ports = this.ports;

    if (
      from.length === 0 ||
      to.length === 0 ||
      [...from, ...to].some((glob) => glob.trim() === "")
    ) {
      throw new InvalidRequest([
        "a forbid rule needs a from glob and a to glob",
      ]);
    }

    const original = ports.policy.text(root).text;
    const read = ports.keyedText.plain(original);

    if ("invalid" in read) {
      return { status: "invalid-yaml", message: read.invalid };
    }

    const present = read.value as { forbid?: unknown } | null;
    const duplicate =
      Array.isArray(present?.forbid) &&
      present.forbid.some(
        (entry) =>
          typeof entry === "object" &&
          entry !== null &&
          AddForbidUseCase.sameGlobs(
            (entry as { from?: unknown }).from,
            from,
          ) &&
          AddForbidUseCase.sameGlobs((entry as { to?: unknown }).to, to),
      );

    if (duplicate) {
      return { status: "duplicate" };
    }

    const text = ports.keyedText.rewrite(original, [
      { op: "append-rules", name: "forbid", rules: [{ from, to }] },
    ]);
    const invalid = PolicyEdit.of(original, text).introducedProblems(
      ports.policy,
    );

    if (invalid !== null) {
      return { status: "refused", reason: invalid };
    }

    ports.policy.saveText(root, text);

    return { status: "added" };
  }
}
