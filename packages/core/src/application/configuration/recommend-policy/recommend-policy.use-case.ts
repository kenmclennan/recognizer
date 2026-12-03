import {
  AssistantOutcome,
  type RecommendOutcome,
} from "../../../domain/configuration/assistant-outcome.value-object.js";
import type { ConfigurationPorts } from "../../../domain/configuration/configuration-ports.port.js";
import { HeldSetupSurvey } from "../../../domain/configuration/held-setup-survey.value-object.js";
import { PolicyRecommendationRequest } from "../../../domain/configuration/policy-recommendation-request.value-object.js";
import { PolicyRecommendations } from "../../../domain/configuration/policy-recommendations.value-object.js";
import { SETUP_ASSISTANT_TEXT } from "../../../domain/configuration/setup-assistant-text.value-object.js";
import { Repository } from "../../../domain/repository.js";
import { ScanInProgress } from "../../../domain/run/scan-status.value-object.js";
import { RepositoryRoot } from "../../../domain/shared/repository-root.value-object.js";
import type {
  RecommendPolicy,
  RecommendPolicyInput,
} from "./recommend-policy.port.js";

export class RecommendPolicyUseCase implements RecommendPolicy {
  constructor(private readonly ports: ConfigurationPorts) {}

  async execute(input: RecommendPolicyInput): Promise<RecommendOutcome> {
    const ports = this.ports;
    const stop = input.stop;
    const status = ports.lock.status(input.root);

    if (status.running) {
      return {
        status: "refused",
        reason: new ScanInProgress(status).refusalReason(),
      };
    }

    const held = HeldSetupSurvey.of(
      ports.surveys.find(input.run),
      input.run,
      input.root,
    );
    const survey = held.survey();

    if (survey === null) {
      return { status: "refused", reason: held.refusal() };
    }

    const policy = ports.policyDocuments.read(input.root);

    if (!policy.ok) {
      return {
        status: "refused",
        reason: `the policy could not be read: ${policy.reason}`,
      };
    }

    const request = PolicyRecommendationRequest.about(survey);
    const running = ports.assistant.ask({
      root: input.root.value,
      model: input.model,
      prompt: request.prompt(),
      schema: request.schema(),
      allow: request.allow(),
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
          policy.document,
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
