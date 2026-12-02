import type { Git } from "../../domain/shared/git.port.js";
import type { LimiterService } from "../services/limiter.service.js";
import type { Forge } from "./ports/forge.js";

export interface HistoryPorts {
  readonly git: Git;
  readonly forge: Forge;
  readonly limiter: LimiterService;
}
