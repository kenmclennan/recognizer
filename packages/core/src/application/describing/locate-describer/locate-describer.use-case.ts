import type { Describer } from "../../../domain/describing/describer.port.js";
import { NONE_REGISTERED } from "../../../domain/describing/describer-ref.value-object.js";
import type { LocatedDescriber } from "../../../domain/describing/located-describer.value-object.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { LocateDescriber } from "./locate-describer.port.js";

export class LocateDescriberUseCase implements LocateDescriber {
  constructor(private readonly describer: Pick<Describer, "locate">) {}

  locate(root: RepositoryRoot): LocatedDescriber {
    const located = this.describer.locate(root);

    if (located.unreadable !== undefined) {
      throw new InvalidRequest([located.unreadable]);
    }

    if (located.describer === null) {
      throw new InvalidRequest([NONE_REGISTERED]);
    }

    return located;
  }
}
