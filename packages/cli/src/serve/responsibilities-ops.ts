import {
  ReadResponsibilityStatesUseCase,
  RepositoryRoot,
  type ResponsibilityStatesView,
} from "@recognizer/core";
import { ConfigAdapter } from "../adapters/filesystem/config-adapter.js";
import { ResponsibilitiesAdapter } from "../adapters/filesystem/responsibilities-adapter.js";
import { StructureAdapter } from "../adapters/filesystem/structure-adapter.js";
import { DescriberAdapter } from "../adapters/plugins/describer-adapter.js";
import type { Io } from "../cli.js";

export function readResponsibilitiesOp(
  io: Io,
  root: string,
  modules: string[],
): ResponsibilityStatesView {
  return new ReadResponsibilityStatesUseCase({
    structure: new StructureAdapter(io),
    describer: new DescriberAdapter(io),
    responsibilities: new ResponsibilitiesAdapter(io),
    config: new ConfigAdapter(io, "all"),
  }).read({ root: RepositoryRoot.of(root), modules });
}
