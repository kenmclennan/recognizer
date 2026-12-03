import {
  Neighbours,
  type NeighboursAnswer,
} from "../../../domain/neighbours.js";
import type { AskUses, AskUsesPorts, AskUsesRequest } from "./ask-uses.port.js";

export class AskUsesUseCase implements AskUses {
  constructor(private readonly ports: AskUsesPorts) {}

  execute(request: AskUsesRequest): NeighboursAnswer {
    return new Neighbours(this.ports.freshRepository(request.root)).around(
      request.module,
      "uses",
    );
  }
}
