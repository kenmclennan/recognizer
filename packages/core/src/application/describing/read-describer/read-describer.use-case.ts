import type { Describer } from "../../../domain/describing/describer.port.js";
import {
  type DescriberRef,
  NONE_REGISTERED,
} from "../../../domain/describing/describer-ref.value-object.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { ReadDescriber } from "./read-describer.port.js";

export class ReadDescriberUseCase implements ReadDescriber {
  constructor(private readonly describer: Pick<Describer, "locate">) {}

  read(root: RepositoryRoot): DescriberRef {
    const located = this.describer.locate(root);

    if (located.unreadable !== undefined) {
      throw new InvalidRequest([located.unreadable]);
    }

    if (located.describer === null) {
      throw new InvalidRequest([NONE_REGISTERED]);
    }

    return located.describer;
  }
}
