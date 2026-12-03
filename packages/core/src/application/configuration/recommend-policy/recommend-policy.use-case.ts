import type { AssistantAllow } from "../../../domain/configuration/assistant.port.js";
import {
  AssistantOutcome,
  type RecommendOutcome,
} from "../../../domain/configuration/assistant-outcome.value-object.js";
import type { ConfigurationPorts } from "../../../domain/configuration/configuration-ports.port.js";
import { PolicyRecommendations } from "../../../domain/configuration/policy-recommendations.value-object.js";
import { SETUP_ASSISTANT_TEXT } from "../../../domain/configuration/setup-assistant-text.value-object.js";
import { NoStop } from "../../../domain/configuration/setup-stop.port.js";
import { Repository } from "../../../domain/repository.js";
import { ScanInProgress } from "../../../domain/run/scan-status.value-object.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  RecommendPolicy,
  RecommendPolicyInput,
} from "./recommend-policy.port.js";

export class RecommendPolicyUseCase implements RecommendPolicy {
  private static readonly ALLOW: AssistantAllow = {
    tools: ["Read", "Glob", "Grep"],
    commands: [
      { command: "recognizer help", anyArguments: true },
      { command: "recognizer plugins", anyArguments: true },
      { command: "recognizer doctor", anyArguments: true },
      { command: "recognizer scan --extract", anyArguments: false },
      { command: "recognizer uses", anyArguments: true },
      { command: "recognizer used-by", anyArguments: true },
    ],
  };

  constructor(private readonly ports: ConfigurationPorts) {}

  async execute(input: RecommendPolicyInput): Promise<RecommendOutcome> {
    const ports = this.ports;

    const stop = input.stop ?? new NoStop();
    const status = ports.lock.status(input.root);

    if (status.running) {
      return {
        status: "refused",
        reason: new ScanInProgress(status).refusalReason(),
      };
    }

    const running = ports.assistant.ask({
      root: input.root.value,
      model: input.model,
      prompt: input.prompt,
      schema: input.schema,
      allow: RecommendPolicyUseCase.ALLOW,
      ...(input.environment === undefined
        ? {}
        : { environment: input.environment }),
      onLine: input.onLine,
    });

    stop.onRequest(() => running.kill());

    const result = await running.result;

    if (!result.started) {
      return {
        status: "unavailable",
        reason:
          result.stderr.trim() === ""
            ? `${SETUP_ASSISTANT_TEXT.program} could not start`
            : result.stderr.trim(),
      };
    }

    if (stop.requested()) {
      return { status: "cancelled" };
    }

    const assistant = AssistantOutcome.of(result);
    const outcome = assistant.outcome();

    if (outcome.status !== "proposal") {
      return outcome;
    }

    try {
      return {
        ...outcome,
        output: PolicyRecommendations.against(
          ports.policy,
          input.root,
          ports.reads.cachedScans(input.root) ?? Repository.empty,
        ).recommend(outcome.output),
      };
    } catch (error) {
      const reason =
        (error as { messages?: string[] }).messages?.join("; ") ??
        (error as Error).message;

      return assistant.rejected(reason);
    }
  }
}
