import { parseArgs } from "node:util";
import {
  InstallAgentFilesUseCase,
  UninstallAgentFilesUseCase,
} from "@recognizer/core";
import { AgentFilesAdapter } from "./adapters/filesystem/agent-files-adapter.js";
import type { Io } from "./cli.js";
import { asInputError, InputError } from "./errors.js";
import { SKILLS } from "./skills.js";

export function runAgents(argv: string[], io: Io): number {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: { json: { type: "boolean" } },
  });
  const [subcommand, ...extra] = positionals;

  if (
    (subcommand !== "install" && subcommand !== "uninstall") ||
    extra.length > 0
  ) {
    throw new InputError([
      "usage: recognizer agents install|uninstall [--json]",
    ]);
  }

  const changes = asInputError(() => {
    const files = new AgentFilesAdapter(io);

    return subcommand === "install"
      ? new InstallAgentFilesUseCase(files, JSON).execute(SKILLS)
      : new UninstallAgentFilesUseCase(files, JSON).execute(SKILLS);
  });

  if (values.json) {
    io.stdout(`${JSON.stringify({ changes }, null, 2)}\n`);
  } else {
    io.stdout(changes.length === 0 ? "no change\n" : `${changes.join("\n")}\n`);
  }

  return 0;
}
