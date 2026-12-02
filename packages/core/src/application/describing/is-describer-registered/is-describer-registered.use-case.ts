import type { LocatedDescriber } from "../../../domain/describing/located-describer.value-object.js";
import type { IsDescriberRegistered } from "./is-describer-registered.port.js";

export class IsDescriberRegisteredUseCase implements IsDescriberRegistered {
  isRegistered(located: LocatedDescriber): boolean {
    return located.describer !== null;
  }
}
