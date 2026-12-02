import {
  baselineAcceptance,
  buildFreshness,
  type DocumentFreshness,
  documentFreshness,
  type Finding,
  folderStandings,
  type HealthDisc,
  type ModuleStanding,
  measuredFiles,
  moduleStandings,
  type PolicyRule,
  type Principle,
  type Repository,
  type SensorFindings,
  SensorResult,
} from "@recognizer/core";

type Measuring = {
  name: string;
  measured?: { inputs?: Record<string, string>; tests?: string } | undefined;
};

export function factsFor(
  repository: Repository,
  entries: readonly Measuring[],
  tests: string | null,
): Record<string, DocumentFreshness> {
  const facts: Record<string, DocumentFreshness> = {};

  for (const { name, measured } of entries) {
    if (measured !== undefined) {
      facts[name] = documentFreshness(repository, measured, tests);
    }
  }

  return facts;
}

export function visibleFor(
  documents: readonly SensorFindings[],
  repository: Repository,
  tests: string | null,
  accepted: ReadonlySet<string> = new Set(),
): Record<string, Finding[]> {
  const visible: Record<string, Finding[]> = {};

  for (const document of documents) {
    visible[document.sensor.name] = SensorResult.of(document).visible(
      buildFreshness(repository, tests),
      baselineAcceptance(accepted),
    );
  }

  return visible;
}

export function splitFor(
  repository: Repository,
  documents: readonly SensorFindings[],
  tests: string | null,
  accepted: ReadonlySet<string> = new Set(),
): Record<string, { shown: Finding[]; hidden: Finding[]; visible: Finding[] }> {
  const visible = visibleFor(documents, repository, tests, accepted);
  const split: Record<
    string,
    { shown: Finding[]; hidden: Finding[]; visible: Finding[] }
  > = {};

  for (const document of documents) {
    const name = document.sensor.name;

    split[name] = {
      ...SensorResult.of(document).split(buildFreshness(repository, tests)),
      visible: visible[name] ?? [],
    };
  }

  return split;
}

export function standingFor(
  repository: Repository,
  documents: readonly SensorFindings[],
  accepted: ReadonlySet<string>,
  measured: Record<string, string[]>,
  published: readonly Principle[] = [],
  modules?: readonly string[],
  tests: string | null = null,
): Record<string, ModuleStanding> {
  const visible = visibleFor(documents, repository, tests, accepted);

  return moduleStandings({
    modules: modules ?? repository.files.map((file) => file.path),
    documents: documents.map((document) => ({
      ...document,
      findings: visible[document.sensor.name] ?? [],
    })),
    measured: new Set(Object.values(measured).flat()),
    published,
  });
}

export function foldersFor(
  repository: Repository,
  documents: readonly SensorFindings[],
  accepted: ReadonlySet<string>,
  measured: Record<string, string[]>,
  published: readonly Principle[] = [],
  modules?: readonly string[],
  tests: string | null = null,
): Record<string, HealthDisc> {
  return folderStandings({
    modules: modules ?? repository.files.map((file) => file.path),
    standings: standingFor(
      repository,
      documents,
      accepted,
      measured,
      published,
      modules,
      tests,
    ),
  });
}

export function measuredFor(
  repository: Repository,
  documents: readonly SensorFindings[],
  tests: string | null,
  policy: readonly PolicyRule[] | null = null,
  narrowed: readonly string[] = ["structure"],
): Record<string, string[]> {
  const measured: Record<string, string[]> = {};

  for (const document of documents) {
    const name = document.sensor.name;

    measured[name] = measuredFiles(
      repository,
      policy,
      narrowed.includes(name),
      documentFreshness(
        repository,
        measuredOfDocument(document).measured ?? {},
        tests,
      ),
    );
  }

  return measured;
}

export function measuredOfDocument(document: {
  sensor: { name: string };
  inputs?: Record<string, string> | undefined;
  tests?: string | undefined;
}): Measuring {
  return {
    name: document.sensor.name,
    measured: {
      ...(document.inputs === undefined ? {} : { inputs: document.inputs }),
      ...(document.tests === undefined ? {} : { tests: document.tests }),
    },
  };
}
