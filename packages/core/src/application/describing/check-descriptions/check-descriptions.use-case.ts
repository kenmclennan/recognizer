import { DescribeSubject } from "../../../domain/describing/describe-subject.value-object.js";
import type { Describer } from "../../../domain/describing/describer.port.js";
import type { ResponsibilitiesRepository } from "../../../domain/describing/responsibilities.repository.js";
import { Neighbours } from "../../../domain/neighbours.js";
import type {
  CheckDescriptions,
  CheckDescriptionsRequest,
  DescriptionRow,
  DescriptionsCheck,
} from "./check-descriptions.port.js";

export class CheckDescriptionsUseCase implements CheckDescriptions {
  constructor(
    private readonly ports: {
      describer: Pick<Describer, "readSource">;
      responsibilities: Pick<ResponsibilitiesRepository, "read">;
    },
  ) {}

  check(request: CheckDescriptionsRequest): DescriptionsCheck {
    const { root, repository, names } = request;
    const lines = this.ports.responsibilities.read(root);
    const known = Neighbours.moduleNames(repository);

    DescribeSubject.requireKnown(repository, names);

    const ids = (names.length > 0 ? names : known).slice().sort();
    const subjects = ids.map((id) =>
      DescribeSubject.of(
        (path) => this.ports.describer.readSource(root, path),
        repository,
        id,
        lines,
        request.describer,
      ),
    );
    const gone =
      names.length > 0 ? [] : lines.ids().filter((id) => !known.includes(id));
    const counts = { current: 0, outOfDate: 0, missing: 0, unreadable: 0 };

    const rows = subjects.map((subject): DescriptionRow => {
      const status = subject.status.status;

      if (status === "current") {
        counts.current += 1;
      } else if (status === "out-of-date") {
        counts.outOfDate += 1;
      } else if (status === "missing") {
        counts.missing += 1;
      } else {
        counts.unreadable += 1;
      }

      return {
        module: subject.id,
        status,
        line: lines.get(subject.id)?.line ?? null,
        reasons:
          subject.status.status === "out-of-date" ? subject.status.reasons : [],
      };
    });

    return {
      ok: rows.every((row) => row.status === "current"),
      counts,
      modules: rows,
      gone,
    };
  }
}
