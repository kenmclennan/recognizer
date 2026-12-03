import {
  DEFAULT_STRUCTURE_SETTINGS,
  LanguageBehaviour,
  MeasuredFiles,
  PluginName,
  Registration,
  RegistrationFileName,
  type Repository,
  RepositoryRoot,
  StructureSensing,
  type StructureSettings,
} from "@recognizer/core";
import { manifestText } from "../../../sensor-structure/src/manifest.js";
import { FindingsAdapter } from "../../src/adapters/filesystem/findings-adapter.js";
import { PolicyAdapter } from "../../src/adapters/filesystem/policy-adapter.js";
import type { Io } from "../../src/cli.js";
import { freshScans } from "../../src/freshness.js";
import { installedLanguages } from "../../src/published-languages.js";
import { REGISTRY_FOLDER } from "../registered-plugins.js";
import { structureProgram } from "./structure-program.js";

export const STRUCTURE_PROGRAMS = {
  "recognizer-sense-structure": structureProgram(manifestText),
};

interface Placing {
  files: {
    writeFile(path: string, text: string): void;
    readFile(path: string): string;
  };
}

export function registerStructure(io: Placing): void {
  const command = ["/registered/recognizer-sense-structure"];

  io.files.writeFile(
    `${REGISTRY_FOLDER}/${new RegistrationFileName("sensor", "structure").text()}`,
    new Registration({
      kind: "sensor",
      name: "structure",
      command,
      manifest: [...command, "manifest"],
    }).serialized(),
  );
}

export function arrangeStructure(
  io: Io & Placing,
  root: string,
  options: { settings?: StructureSettings; repository?: Repository } = {},
): void {
  registerStructure(io);

  const repository =
    options.repository ?? freshScans(io, root, ["sensors"]).repository;
  const commit = repository.extractions[0]?.commit ?? "";
  const modified = repository.extractions.some(
    (extraction) => extraction.modified !== false,
  );
  const sensed = new StructureSensing(
    repository,
    new PolicyAdapter(io).rules(RepositoryRoot.of(root)),
    options.settings ?? DEFAULT_STRUCTURE_SETTINGS,
    new LanguageBehaviour(installedLanguages(io).rules()),
  ).sense({ sensor: PluginName.of("structure"), commit, modified });
  const findings = new FindingsAdapter(io);

  findings.save(RepositoryRoot.of(root), sensed.document);
  const declare = (
    name: string,
    granularity: "module" | "member" | "folder",
    type: "count" | "ratio" = "count",
  ) => ({ name, type, granularity, bad: "high" as const });
  const values: Record<string, Record<string, number>> = {};
  const put = (metric: string, id: string, value: number | null) => {
    if (value !== null) {
      values[metric] = { ...values[metric], [id]: value };
    }
  };

  for (const row of sensed.metrics) {
    put("afferent", row.id, row.afferent);
    put("efferent", row.id, row.efferent);
    put("instability", row.id, row.instability);
    put("abstractness", row.id, row.abstractness);
  }

  for (const row of sensed.folder_metrics) {
    put("folder_modules", row.id, row.modules);
    put("folder_afferent", row.id, row.afferent);
    put("folder_efferent", row.id, row.efferent);
    put("folder_instability", row.id, row.instability);
    put("folder_exported_members", row.id, row.exported_members);
    put("folder_abstract_members", row.id, row.abstract_members);
    put("folder_abstractness", row.id, row.abstractness);
    put("folder_distance", row.id, row.distance);
  }

  io.files.writeFile(
    `${root}/.recognizer/cache/overlays/structure.json`,
    `${JSON.stringify(
      {
        overlay_version: 2,
        commit,
        modified,
        producer: { name: "structure", version: "1" },
        inputs: new MeasuredFiles(repository, null).inputs(),
        metrics: [
          declare("duplication", "module"),
          declare("afferent", "module"),
          declare("efferent", "module"),
          declare("instability", "module", "ratio"),
          declare("abstractness", "module", "ratio"),
          ...[
            "folder_modules",
            "folder_afferent",
            "folder_efferent",
            "folder_instability",
            "folder_exported_members",
            "folder_abstract_members",
            "folder_abstractness",
            "folder_distance",
          ].map((name) =>
            declare(
              name,
              "folder",
              /instability|abstractness|distance/.test(name)
                ? "ratio"
                : "count",
            ),
          ),
        ],
        values,
      },
      null,
      2,
    )}\n`,
  );
}
