import {
  Neighbours,
  type NeighboursAnswer,
} from "../../../domain/neighbours.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type { AskUses, AskUsesPorts, AskUsesRequest } from "./ask-uses.port.js";

export class AskUsesUseCase implements AskUses {
  constructor(private readonly ports: AskUsesPorts) {}

  execute(request: AskUsesRequest): NeighboursAnswer {
    return new Neighbours(
      this.ports.freshRepository(RepositoryRoot.of(request.root)),
    ).around(request.module, "uses");
  }
}
