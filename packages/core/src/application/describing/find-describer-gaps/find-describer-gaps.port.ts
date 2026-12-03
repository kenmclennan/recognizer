import type { FindDescriberGapsInput } from "../../../domain/describing/describer.port.js";
import type { Gap } from "../../../domain/sensing/gap.value-object.js";

export interface FindDescriberGaps {
  find(input: FindDescriberGapsInput): Gap[];
}
