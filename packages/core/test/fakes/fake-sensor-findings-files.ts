import {
  CheckedFinding,
  FindingsFileReading,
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
} from "../../src/index.js";
import type { FakeFindingsRepository } from "./fake-findings-repository.js";

export class FakeSensorFindingsFiles implements SensorFindingsFiles {
  readonly gathers: { root: string; allowed: string[] }[] = [];

  constructor(
    private readonly findings: FakeFindingsRepository,
    private readonly tests: TestsDigestPorts,
  ) {}

  gather(
    say: Say,
    root: RepositoryRoot,
    repository: Repository,
    allowed: string[],
  ): StoredSensorResults {
    this.gathers.push({ root: root.value, allowed });

    const digest = new TestsDigest(this.tests);
    const builtIn = this.findings.builtInSensor();
    const reading = new FindingsFileReading(
      builtIn,
      digest.freshnessFor(root, repository),
      { skip: [], allowed },
    );
    const gathered: GatheredFindings[] = reading.outcomes(
      this.findings.readAll(),
    );

    for (const outcome of gathered) {
      const notice = reading.notice(outcome);

      if (notice !== null) {
        say("stderr", notice);
      }
    }

    const overlays = this.findings.readOverlays();

    return {
      gathered,
      hiddenKeys: new Set(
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
      ),
      overlays,
      tests: new SensorResultsTally().needsTests(overlays)
        ? digest.current(root, repository)
        : null,
    };
  }
}
