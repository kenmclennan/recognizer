import type { DescriberRef } from "../../../domain/describing/describer-ref.value-object.js";
import type { DescribingSettings } from "../../../domain/describing/describing-settings.value-object.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface ReadDescribingSettings {
  read(describer: DescriberRef, root: RepositoryRoot): DescribingSettings;
}
