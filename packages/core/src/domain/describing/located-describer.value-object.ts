import type { ManifestRead } from "../plugins/plugin-manifest.value-object.js";
import { DescriberRef } from "./describer-ref.value-object.js";
import { DESCRIBER_RUN_WORDS } from "./describer-run-words.value-object.js";

export class LocatedDescriber {
  constructor(
    readonly describer: DescriberRef | null,
    readonly unreadable?: string,
    readonly install?: string,
  ) {}

  static of(
    command: readonly string[] | null,
    manifest: ManifestRead | null,
  ): LocatedDescriber {
    if (command === null || manifest === null) {
      return new LocatedDescriber(null);
    }

    if (!manifest.ok) {
      return new LocatedDescriber(null, manifest.reason);
    }

    if (manifest.manifest.prompt_version === undefined) {
      return new LocatedDescriber(
        null,
        `${command.join(" ")} manifest has no prompt_version`,
      );
    }

    return new LocatedDescriber(
      new DescriberRef(
        [...command, ...DESCRIBER_RUN_WORDS],
        manifest.manifest.prompt_version,
      ),
      undefined,
      manifest.manifest.install,
    );
  }
}
