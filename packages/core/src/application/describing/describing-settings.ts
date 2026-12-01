import type { Prices } from "../../domain/describing/describe-projection.js";
import { unsetDescribingProblem } from "../../domain/describing/unset-placeholder.js";
import { InvalidRequest } from "../../domain/invalid-request.js";
import {
  describingValuesFrom,
  storedDescribing,
} from "../configuration/stored-app-settings.js";
import type { DescribingPorts } from "./internal/describing-ports.js";
import type { DescriberRef } from "./ports/describer-ref.js";

export interface DescribingSettings {
  concurrentRuns: number;
  values: Record<string, string | number | boolean>;
  prices: Prices | undefined;
}

export function describingSettings(
  ports: DescribingPorts,
  describer: DescriberRef,
  root: string,
): DescribingSettings {
  const source = ports.describer.describingSource(describer, root);
  const stored = storedDescribing(source.config);
  const { concurrentRuns, values } = describingValuesFrom(
    stored,
    source.published,
  );
  const unset = unsetDescribingProblem(describer.command, values);

  if (unset !== null) {
    throw new InvalidRequest([unset]);
  }

  return { concurrentRuns, values, prices: source.prices };
}
