import type { KeyEditPorts } from "../../../domain/configuration/configuration-ports.port.js";
import { KeyPublication } from "../../../domain/configuration/key-publication.value-object.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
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

    const current = ports.config.load(root);

    if (!current.matches(baseHash)) {
      return { status: "changed", reason: WriteConfigEditsUseCase.CHANGED };
    }

    try {
      const published = KeyPublication.ofConfig(
        ports.keyOwners.schemas(root),
      ).published();
      let file = current;

      for (const edit of edits) {
        const keyEdits = file.edits(published);
        const outcome = keyEdits.edit(
          ports.keyedText,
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
          file = file.withText(outcome.text);
        }
      }

      ports.config.save(file);

      return { status: "written", text: file.text };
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
