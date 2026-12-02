import type { RecommendOutcome } from "../../../domain/configuration/assistant-outcome.value-object.js";
import type { SetupStop } from "../../../domain/configuration/setup-stop.port.js";
import type { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";

export interface RecommendPolicyInput {
  root: RepositoryRoot;
  model: string;
  prompt: string;
  schema: string;
  onLine: (line: string) => void;
  environment?: Readonly<Record<string, string>>;
  stop?: SetupStop;
}

export interface RecommendPolicy {
  execute(input: RecommendPolicyInput): Promise<RecommendOutcome>;
}
