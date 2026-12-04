import {
  CheckedFinding,
  type Digest,
  FindingsFileReading,
  type FindingsRepository,
  type GatheredFindings,
  type Measured,
  PluginName,
  type Repository,
  type RepositoryRoot,
  type Say,
  type SensorFindingsFiles,
  SensorResultsTally,
  Staleness,
  type StoredSensorResults,
  type TestHashes,
  TestsDigest,
} from "@recognizer/core";

export interface SensorFindingsFilesPorts {
  readonly testHashes: TestHashes;
  readonly digest: Digest;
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
    let tests: TestsDigest | undefined;
    const testsDigest = (): TestsDigest => {
      tests ??= TestsDigest.over(
        this.ports.testHashes.read(root, repository.scannedHashes()),
        this.ports.digest,
      );

      return tests;
    };
    const gathered = this.findings(say, root, allowed, (measured) =>
      measured.tests === undefined
        ? new Staleness(repository, TestsDigest.NONE)
        : new Staleness(repository, testsDigest()),
    );
    const overlays = this.ports.findings.readOverlays(root);

    return {
      gathered,
      hiddenKeys: this.hiddenKeys(gathered),
      overlays,
      tests: new SensorResultsTally().needsTests(overlays)
        ? testsDigest()
        : TestsDigest.NONE,
    };
  }

  private findings(
    say: Say,
    root: RepositoryRoot,
    allowed: string[],
    freshnessOf: (measured: Measured) => Staleness,
  ): GatheredFindings[] {
    const reading = new FindingsFileReading(
      this.ports.findings.builtInSensor(),
      freshnessOf,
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
