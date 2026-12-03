import { InvalidRequest } from "../../domain/invalid-request.js";
import { NO_DESCRIBER_REGISTERED } from "../../domain/plugins/requested-sensors.value-object.js";
import type { DescribingPorts } from "./internal/describing-ports.js";
import type { LocatedDescriber } from "./ports/describer.js";

export type { LocatedDescriber };

export function locateDescriber(
  ports: DescribingPorts,
  root: string,
): LocatedDescriber {
  const located = ports.describer.locate(root);

  if (located.unreadable !== undefined) {
    throw new InvalidRequest([located.unreadable]);
  }

  if (located.describer === null) {
    throw new InvalidRequest([NO_DESCRIBER_REGISTERED]);
  }

  return located;
}
