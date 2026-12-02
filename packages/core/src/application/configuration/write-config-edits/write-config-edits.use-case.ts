import type { KeyEditPorts } from "../../../domain/configuration/configuration-ports.port.js";
import { KeyEdits } from "../../../domain/configuration/key-edits.value-object.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import { KeyPublicationService } from "../services/key-publication.service.js";
import type {
  ConfigEdit,
  WriteConfigEdits,
  WriteConfigEditsOutcome,
  WriteConfigEditsRequest,
} from "./write-config-edits.port.js";

export class WriteConfigEditsUseCase implements WriteConfigEdits {
  private static readonly CHANGED = "the config changed since it was read";

  constructor(private readonly ports: KeyEditPorts) {}

  private static keyOk(key: string): boolean {
    return (
      key !== "" &&
      !key.startsWith("-") &&
      key.split(".").every((part) => part !== "" && part !== "..") &&
      /^[A-Za-z0-9._<>-]+$/.test(key)
    );
  }

  private static checkEdits(
    edits: ConfigEdit[],
  ): WriteConfigEditsOutcome | null {
    for (const edit of edits) {
      if (!WriteConfigEditsUseCase.keyOk(edit.key)) {
        return {
          status: "refused",
          key: edit.key,
          reason: `${edit.key} is not a config key`,
        };
      }

      if (edit.op === "set" && (edit.value ?? null) === null) {
        return {
          status: "refused",
          key: edit.key,
          reason: "a set needs a value",
        };
      }
    }

    return null;
  }

  execute({
    root,
    edits,
    baseHash,
  }: WriteConfigEditsRequest): WriteConfigEditsOutcome {
    const ports = this.ports;

    const invalid = WriteConfigEditsUseCase.checkEdits(edits);

    if (invalid !== null) {
      return invalid;
    }

    const current = ports.config.text(root);

    if (current.hash !== baseHash) {
      return { status: "changed", reason: WriteConfigEditsUseCase.CHANGED };
    }

    try {
      const published = new KeyPublicationService(ports.keyOwners).publishedFor(
        "config",
        root,
      );
      let text = current.text;

      for (const edit of edits) {
        const keyEdits = KeyEdits.of(ports.keyedText, text, published);
        const outcome = keyEdits.edit(
          edit.op === "add-section" ? "add-section" : edit.op,
          edit.key,
          edit.value ?? undefined,
        );

        if (outcome.status === "refused") {
          return {
            status: "refused",
            key: edit.key,
            reason: `${outcome.reason}${keyEdits.refusalSuffix(outcome.reason)}`,
          };
        }

        if (outcome.status === "ok") {
          text = outcome.text;
        }
      }

      ports.config.saveText(root, text);

      return { status: "written", text };
    } catch (error) {
      if (error instanceof InvalidRequest) {
        return {
          status: "refused",
          key: null,
          reason: error.messages[0] ?? error.message,
        };
      }

      throw error;
    }
  }
}
