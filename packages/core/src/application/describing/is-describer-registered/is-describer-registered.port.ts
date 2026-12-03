import type { LocatedDescriber } from "../../../domain/describing/located-describer.value-object.js";

export interface IsDescriberRegistered {
  isRegistered(located: LocatedDescriber): boolean;
}
