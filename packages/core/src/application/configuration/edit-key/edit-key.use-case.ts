import type { KeyEditPorts } from "../../../domain/configuration/configuration-ports.port.js";
import { MISSING_POLICY } from "../../../domain/configuration/key-edits.value-object.js";
import { KeyPublication } from "../../../domain/configuration/key-publication.value-object.js";
import { PolicyFile } from "../../../domain/configuration/policy-file.entity.js";
import type {
  EditKey,
  EditKeyOutcome,
  EditKeyRequest,
} from "./edit-key.port.js";

export class EditKeyUseCase implements EditKey {
  constructor(private readonly ports: KeyEditPorts) {}

  execute({ subject, root, verb, key, value }: EditKeyRequest): EditKeyOutcome {
    const ports = this.ports;

    const published = (
      subject === "policy"
        ? KeyPublication.ofPolicy()
        : KeyPublication.ofConfig(ports.keyOwners.schemas(root))
    ).published();
    const current =
      subject === "config" ? ports.config.load(root) : ports.policy.load(root);
    const edits = current.edits(published);
    const refused = (reason: string): EditKeyOutcome => ({
      status: "refused",
      key,
      reason,
      suffix: edits.refusalSuffix(reason),
    });

    if (
      !current.present &&
      subject === "policy" &&
      verb !== "set" &&
      verb !== "add" &&
      verb !== "add-section"
    ) {
      return { status: "missing", reason: MISSING_POLICY };
    }

    if (verb === "list") {
      const listing = edits.list(ports.keyedText);

      return listing.skipped.length === 0
        ? { status: "ok", lines: listing.lines }
        : {
            status: "skipped",
            lines: listing.lines,
            paths: listing.skipped,
            why:
              published.notAnswering === null
                ? ""
                : `: ${published.notAnswering}`,
          };
    }

    if (verb === "get") {
      const outcome = edits.read(ports.keyedText, key);

      if (outcome.status === "refused") {
        return refused(outcome.reason);
      }

      return outcome.status === "absent"
        ? { status: "absent" }
        : { status: "ok", lines: outcome.lines };
    }

    const outcome = edits.edit(ports.keyedText, verb, key, value);

    if (outcome.status === "refused") {
      return refused(outcome.reason);
    }

    if (outcome.status === "absent") {
      return { status: "absent" };
    }

    if (current instanceof PolicyFile) {
      const edited = current.withText(outcome.text);

      if (edited.differsFrom(current)) {
        const invalid = current.introducedProblems(edited, ports.policy);

        if (invalid !== null) {
          return refused(invalid);
        }
      }

      if (edited.differsFrom(current) || !current.present) {
        ports.policy.save(edited);
      }

      return { status: "ok", lines: [] };
    }

    const edited = current.withText(outcome.text);

    if (edited.differsFrom(current) || !current.present) {
      ports.config.save(edited);
    }

    return { status: "ok", lines: [] };
  }
}
