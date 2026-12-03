import { InvalidRequest } from "../../../domain/invalid-request.js";
import { Neighbours } from "../../../domain/neighbours.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import { CallerIndex } from "../../../domain/visualisation/caller-index.value-object.js";
import type {
  AskCallers,
  AskCallersPorts,
  AskCallersRequest,
  CallersAnswer,
} from "./ask-callers.port.js";

export class AskCallersUseCase implements AskCallers {
  constructor(private readonly ports: AskCallersPorts) {}

  execute(request: AskCallersRequest): CallersAnswer {
    const repository = this.ports.freshRepository(
      RepositoryRoot.of(request.root),
    );

    if (!Neighbours.moduleNames(repository).includes(request.module)) {
      throw new InvalidRequest([`no such file: ${request.module}`]);
    }

    const index = CallerIndex.of(repository);

    if (!index.known(request.module)) {
      throw new InvalidRequest([`scan has no call data for ${request.module}`]);
    }

    const { callers, constructed } = index.of(request.module, request.name);

    return {
      module: request.module,
      name: request.name,
      constructed,
      callers,
    };
  }
}
