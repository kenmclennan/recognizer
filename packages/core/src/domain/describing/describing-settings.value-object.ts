import type { PublishedValue } from "../configuration/app-setting-values.specification.js";
import { StoredAppSettings } from "../configuration/stored-app-settings.value-object.js";
import { StoredSection } from "../configuration/stored-section.value-object.js";
import { InvalidRequest } from "../invalid-request.js";
import type { Prices } from "./describe-prices.value-object.js";
import type { DescribingSource } from "./describer.port.js";
import type { DescriberRef } from "./describer-ref.value-object.js";

export class DescribingSettings {
  constructor(
    readonly concurrentRuns: number,
    readonly values: Record<string, PublishedValue>,
    readonly prices: Prices | undefined,
  ) {}

  static from(
    source: DescribingSource,
    describer: DescriberRef,
  ): DescribingSettings {
    const stored = StoredAppSettings.of(source.config).describing();
    const { concurrentRuns, values } = StoredSection.of(
      stored,
    ).describingValuesFrom(source.published);
    const unset = describer.unsetProblem(values);

    if (unset !== null) {
      throw new InvalidRequest([unset]);
    }

    return new DescribingSettings(concurrentRuns, values, source.prices);
  }
}
