import {
  Neighbours,
  type NeighboursAnswer,
} from "../../../domain/neighbours.js";
import type {
  AskUsedBy,
  AskUsedByPorts,
  AskUsedByRequest,
} from "./ask-used-by.port.js";

export class AskUsedByUseCase implements AskUsedBy {
  constructor(private readonly ports: AskUsedByPorts) {}

  execute(request: AskUsedByRequest): NeighboursAnswer {
    return new Neighbours(this.ports.freshRepository(request.root)).around(
      request.module,
      "usedBy",
    );
  }
}
