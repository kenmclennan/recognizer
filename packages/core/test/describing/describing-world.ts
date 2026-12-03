import {
  type DescribeFilesInput,
  DescriberRef,
  DescribeSelection,
  type DescribeWatcher,
  type DescribingPorts,
  type Repository,
  RepositoryRoot,
  type Responsibilities,
  type RunEntry,
  SpendLimit,
} from "../../src/index.js";
import { FakeClock } from "../fakes/fake-clock.js";
import { FakeConfirm } from "../fakes/fake-confirm.js";
import { FakeDescriber } from "../fakes/fake-describer.js";
import { FakeResponsibilitiesRepository } from "../fakes/fake-responsibilities-repository.js";
import { FakeRunLogRepository } from "../fakes/fake-run-log-repository.js";
import { PRICES } from "../fakes/prices.js";
import { repositoryOf } from "../fakes/repository-of.js";

export const ROOT = "/work/describing";

export const AT = RepositoryRoot.of(ROOT);

export class DescribingWorld {
  readonly describer = new FakeDescriber();
  readonly responsibilities = new FakeResponsibilitiesRepository();
  readonly confirm = new FakeConfirm(true);
  readonly clock = new FakeClock();
  readonly runLog = new FakeRunLogRepository();
  readonly said: string[] = [];
  readonly entries: RunEntry[] = [];
  readonly events: string[] = [];

  constructor() {
    this.describer.registered = true;
  }

  get ports(): DescribingPorts {
    return {
      describer: this.describer,
      confirm: this.confirm,
      clock: this.clock,
      responsibilities: this.responsibilities,
      runLog: this.runLog,
    };
  }

  repository(...ids: string[]): Repository {
    return repositoryOf(
      Object.fromEntries(ids.map((id) => [id, `scan-${id}`])),
      [],
    );
  }

  line(id: string, over: { sourceHash?: string; version?: string } = {}): void {
    const held = this.responsibilities.read(AT);

    held.set(id, {
      line: `line of ${id}`,
      sourceHash: over.sourceHash ?? `hash-${id}`,
      describer: this.describer.command,
      version: over.version ?? this.describer.version,
    });
    this.responsibilities.write(AT, held);
  }

  describerRef(): DescriberRef {
    return new DescriberRef(this.describer.command, this.describer.version);
  }

  lines(): Responsibilities {
    return this.responsibilities.read(AT);
  }

  request(
    repository: Repository,
    over: Partial<DescribeFilesInput> = {},
    watching: Partial<DescribeWatcher> = {},
  ): DescribeFilesInput {
    return {
      root: AT,
      repository,
      describer: this.describerRef(),
      selection: DescribeSelection.stale(),
      values: { model: "opus" },
      concurrentRuns: 1,
      prices: PRICES,
      spendLimit: SpendLimit.none(),
      lock: null,
      record: null,
      watcher: {
        projected: () => {},
        asking: async () => {},
        answered: () => {},
        started: () => {},
        entry: (entry) => this.entries.push(entry),
        event: () => {},
        say: (_stream, text) => this.said.push(text),
        ...watching,
      },
      ...over,
    };
  }
}
