import type { KeyEditPorts } from "../../../domain/configuration/configuration-ports.port.js";
import {
  KeyEdits,
  MISSING_POLICY,
} from "../../../domain/configuration/key-edits.value-object.js";
import { PolicyEdit } from "../../../domain/configuration/policy-edit.value-object.js";
import { KeyPublicationService } from "../services/key-publication.service.js";
import type {
  EditKey,
  EditKeyOutcome,
  EditKeyRequest,
} from "./edit-key.port.js";

export class EditKeyUseCase implements EditKey {
  constructor(private readonly ports: KeyEditPorts) {}

  execute({ subject, root, verb, key, value }: EditKeyRequest): EditKeyOutcome {
    const ports = this.ports;

    const repository = subject === "config" ? ports.config : ports.policy;
    const published = new KeyPublicationService(ports.keyOwners).publishedFor(
      subject,
      root,
    );
    const current = repository.text(root);
    const edits = KeyEdits.of(ports.keyedText, current.text, published);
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
      const listing = edits.list();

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
      const outcome = edits.read(key);

      if (outcome.status === "refused") {
        return refused(outcome.reason);
      }

      return outcome.status === "absent"
        ? { status: "absent" }
        : { status: "ok", lines: outcome.lines };
    }

    const outcome = edits.edit(verb, key, value);

    if (outcome.status === "refused") {
      return refused(outcome.reason);
    }

    if (outcome.status === "absent") {
      return { status: "absent" };
    }

    if (subject === "policy" && outcome.text !== current.text) {
      const invalid = PolicyEdit.of(
        current.text,
        outcome.text,
      ).introducedProblems(ports.policy);

      if (invalid !== null) {
        return refused(invalid);
      }
    }

    if (outcome.text !== current.text || !current.present) {
      repository.saveText(root, outcome.text);
    }

    return { status: "ok", lines: [] };
  }
}
