import { InvalidRequest } from "../../../domain/invalid-request.js";
import { Neighbours } from "../../../domain/neighbours.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  AskPath,
  AskPathPorts,
  AskPathRequest,
  PathAnswer,
} from "./ask-path.port.js";

export class AskPathUseCase implements AskPath {
  constructor(private readonly ports: AskPathPorts) {}

  execute(request: AskPathRequest): PathAnswer {
    const repository = this.ports.freshRepository(
      RepositoryRoot.of(request.root),
    );
    const modules = Neighbours.moduleNames(repository);

    for (const module of [request.from, request.to]) {
      if (!modules.includes(module)) {
        throw new InvalidRequest([`no such file: ${module}`]);
      }
    }

    return {
      from: request.from,
      to: request.to,
      steps: new Neighbours(repository, modules).shortestPath(
        request.from,
        request.to,
      ),
    };
  }
}
