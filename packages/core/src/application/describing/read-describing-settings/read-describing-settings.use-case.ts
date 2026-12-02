import type { Describer } from "../../../domain/describing/describer.port.js";
import type { DescriberRef } from "../../../domain/describing/describer-ref.value-object.js";
import { DescribingSettings } from "../../../domain/describing/describing-settings.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ReadDescribingSettings } from "./read-describing-settings.port.js";

export class ReadDescribingSettingsUseCase implements ReadDescribingSettings {
  constructor(
    private readonly describer: Pick<Describer, "describingSource">,
  ) {}

  read(describer: DescriberRef, root: RepositoryRoot): DescribingSettings {
    return DescribingSettings.from(
      this.describer.describingSource(describer, root),
      describer,
    );
  }
}
