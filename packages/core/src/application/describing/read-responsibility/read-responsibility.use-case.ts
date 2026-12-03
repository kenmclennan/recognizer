import { DescribeSubject } from "../../../domain/describing/describe-subject.value-object.js";
import type { Describer } from "../../../domain/describing/describer.port.js";
import type { Responsibilities } from "../../../domain/describing/responsibilities.entity.js";
import type { ResponsibilitiesRepository } from "../../../domain/describing/responsibilities.repository.js";
import { InvalidRequest } from "../../../domain/invalid-request.js";
import type {
  ReadResponsibility,
  ReadResponsibilityRequest,
  ResponsibilityRead,
} from "./read-responsibility.port.js";

export class ReadResponsibilityUseCase implements ReadResponsibility {
  constructor(
    private readonly ports: {
      describer: Pick<Describer, "locate" | "readSource">;
      responsibilities: Pick<ResponsibilitiesRepository, "read">;
    },
  ) {}

  read(request: ReadResponsibilityRequest): ResponsibilityRead {
    const { root, repository, id } = request;
    let lines: Responsibilities;

    try {
      lines = this.ports.responsibilities.read(root);
    } catch (error) {
      if (InvalidRequest.is(error)) {
        return { status: "unchecked", line: null };
      }

      throw error;
    }

    const entry = lines.get(id);

    if (entry === undefined) {
      return { status: "missing", line: null };
    }

    const describer = this.ports.describer.locate(root).describer;

    if (describer === null) {
      return { status: "unchecked", line: entry.line };
    }

    const subject = DescribeSubject.of(
      (path) => this.ports.describer.readSource(root, path),
      repository,
      id,
      lines,
      describer,
    );
    const status = subject.status.status;

    return {
      status: status === "unreadable" ? "unchecked" : status,
      line: entry.line,
    };
  }
}
