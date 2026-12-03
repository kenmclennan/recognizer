import {
  CheckedFinding,
  FindingsFileReading,
  type FindingsRepository,
  type GatheredFindings,
  PluginName,
  type Repository,
  type RepositoryRoot,
  type Say,
  type SensorFindingsFiles,
  SensorResultsTally,
  type StoredSensorResults,
  TestsDigest,
  type TestsDigestPorts,
} from "@recognizer/core";

export interface SensorFindingsFilesPorts extends TestsDigestPorts {
  readonly findings: Pick<
    FindingsRepository,
    "readAll" | "readOverlays" | "builtInSensor"
  >;
}

export class SensorFindingsFilesAdapter implements SensorFindingsFiles {
  constructor(private readonly ports: SensorFindingsFilesPorts) {}

  gather(
    say: Say,
    root: RepositoryRoot,
    repository: Repository,
    allowed: string[],
  ): StoredSensorResults {
    const digest = new TestsDigest(this.ports);
    const gathered = this.findings(say, root, repository, allowed, digest);
    const overlays = this.ports.findings.readOverlays(root);

    return {
      gathered,
      hiddenKeys: this.hiddenKeys(gathered),
      overlays,
      tests: new SensorResultsTally().needsTests(overlays)
        ? digest.current(root, repository)
        : null,
    };
  }

  private findings(
    say: Say,
    root: RepositoryRoot,
    repository: Repository,
    allowed: string[],
    digest: TestsDigest,
  ): GatheredFindings[] {
    const reading = new FindingsFileReading(
      this.ports.findings.builtInSensor(),
      digest.freshnessFor(root, repository),
      { skip: [], allowed },
    );
    const outcomes = reading.outcomes(this.ports.findings.readAll(root));

    for (const outcome of outcomes) {
      const notice = reading.notice(outcome);

      if (notice !== null) {
        say("stderr", notice);
      }
    }

    return outcomes;
  }

  private hiddenKeys(gathered: readonly GatheredFindings[]): Set<string> {
    const builtIn = this.ports.findings.builtInSensor();

    return new Set(
      gathered.flatMap((outcome) =>
        outcome.status === "read"
          ? outcome.hidden
              .filter((record) => record.severity === "violation")
              .flatMap(
                (record) =>
                  new CheckedFinding(
                    builtIn,
                    PluginName.parse(outcome.name),
                    record,
                  ).candidate().keys,
              )
          : [],
      ),
    );
  }
}
