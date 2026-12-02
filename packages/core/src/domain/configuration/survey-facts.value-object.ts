import { comparePlugins } from "../plugin-order.js";
import type { InstalledCheck } from "./configuration-ports.port.js";
import { DirectoryPath } from "./directory-path.value-object.js";
import { OrderedText } from "./ordered-text.value-object.js";
import type {
  SurveyCheck,
  SurveyLanguage,
  SurveySuite,
} from "./setup-survey.value-object.js";

type Document = Record<string, unknown>;

export class SurveyFacts {
  private constructor(
    private readonly configured: boolean,
    private readonly document: Document,
  ) {}

  static of(configured: boolean, document: Document): SurveyFacts {
    return new SurveyFacts(configured, document);
  }

  checks(installed: {
    sensors: InstalledCheck[];
    describers: InstalledCheck[];
  }): SurveyCheck[] {
    return [
      {
        id: "core.structure",
        display: "Structure",
        description:
          "the files, imports and policy rules of the repository, read from the scan",
        always_on: true,
        enabled: true,
        runs_tests: false,
        mark: this.configured ? "set-up" : null,
      },
      ...[
        ...installed.sensors.map((sensor) => ({
          name: sensor.name,
          check: {
            id: sensor.name,
            display: sensor.display,
            description: sensor.description ?? "",
            always_on: false,
            enabled: true,
            runs_tests: sensor.runs_tests,
            kind: "sensor" as const,
            mark: null,
          },
        })),
        ...installed.describers.map((describer) => ({
          name: describer.name,
          check: {
            id: describer.name,
            display: describer.display,
            description: describer.description ?? "",
            always_on: false,
            enabled: true,
            runs_tests: false,
            kind: "describer" as const,
            mark: null,
          },
        })),
      ]
        .sort((a, b) =>
          comparePlugins(
            { name: a.name, display: a.check.display },
            { name: b.name, display: b.check.display },
          ),
        )
        .map((one) => one.check),
    ];
  }

  suites(files: string[]): SurveySuite[] {
    const list = this.document.tests;

    if (!this.configured || !Array.isArray(list)) {
      return [];
    }

    const text = (value: unknown) => (typeof value === "string" ? value : "");

    return list
      .filter(
        (entry): entry is Record<string, unknown> =>
          typeof entry === "object" && entry !== null && !Array.isArray(entry),
      )
      .map((entry) => {
        const directory = DirectoryPath.of(
          text(entry.directory) || ".",
        ).normalized();
        const root = directory === "." || directory === "./";
        const holds =
          root ||
          files.some(
            (file) => file === directory || file.startsWith(`${directory}/`),
          );
        const env =
          typeof entry.env === "object" &&
          entry.env !== null &&
          !Array.isArray(entry.env)
            ? Object.fromEntries(
                Object.entries(entry.env).filter(
                  (pair): pair is [string, string] =>
                    typeof pair[1] === "string",
                ),
              )
            : undefined;

        return {
          name: text(entry.name),
          language: text(entry.language),
          directory: text(entry.directory) || ".",
          command: text(entry.command),
          ...(env === undefined || Object.keys(env).length === 0
            ? {}
            : { env }),
          mark: holds ? ("set-up" as const) : ("gone" as const),
        };
      })
      .filter((suite) => suite.name !== "")
      .sort((a, b) => OrderedText.of(a.name).compareTo(b.name));
  }

  marked(languages: SurveyLanguage[], suites: SurveySuite[]): SurveyLanguage[] {
    if (!this.configured) {
      return languages;
    }

    const scanners = this.document.scanners;
    const named = new Set<string>([
      ...suites.map((suite) => suite.language),
      ...(typeof scanners === "object" &&
      scanners !== null &&
      !Array.isArray(scanners)
        ? Object.keys(scanners)
        : []),
    ]);
    const present = new Set(languages.map((one) => one.language));
    const marked = languages.map((one) => ({
      ...one,
      mark: named.has(one.language) ? ("set-up" as const) : ("new" as const),
    }));
    const gone = [...named]
      .filter((language) => language !== "" && !present.has(language))
      .map((language) => ({
        language,
        files: 0,
        folders: [],
        mark: "gone" as const,
      }));

    return [...marked, ...gone].sort((a, b) =>
      OrderedText.of(a.language).compareTo(b.language),
    );
  }
}
