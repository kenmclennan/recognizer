import { InvalidRequest } from "../../../domain/invalid-request.js";
import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import { PluginProgram } from "../../../domain/plugins/plugin-program.value-object.js";
import { PluginProtocol } from "../../../domain/plugins/plugin-protocol.value-object.js";
import { ManifestReaderService } from "../../services/manifest-reader.service.js";
import type {
  RegisterPlugin,
  RegisterPluginRequest,
  RegisterPluginResult,
} from "./register-plugin.port.js";

export type RegisterPluginPorts = Pick<
  PluginPorts,
  "programs" | "located" | "validators" | "registrations"
>;

export class RegisterPluginUseCase implements RegisterPlugin {
  constructor(private readonly ports: RegisterPluginPorts) {}

  register(request: RegisterPluginRequest): RegisterPluginResult {
    const path = this.locate(request.program);
    const read = new ManifestReaderService(this.ports).read(path);

    if (!read.ok) {
      return { status: "failed", message: read.reason };
    }

    const { manifest } = read;
    const { kind, name } = manifest;
    const expected = request.expected;

    if (
      (expected?.kind !== undefined && expected.kind !== kind) ||
      (expected?.name !== undefined && expected.name !== name)
    ) {
      return {
        status: "failed",
        message: `${path} manifest names a ${kind} called ${name}, not the ${expected?.kind ?? kind} ${expected?.name ?? name}`,
      };
    }

    const protocol = new PluginProtocol(this.ports.validators.facts.protocol);
    const judgement = protocol.judge(manifest.protocol);

    if (judgement === "unsupported") {
      return {
        status: "failed",
        message: protocol.unsupportedMessage(
          new PluginProgram(kind, name).text(),
          manifest.protocol,
          manifest.install,
        ),
      };
    }

    if (kind === "describer" && manifest.prompt_version === undefined) {
      return {
        status: "failed",
        message: `${path} manifest has no prompt_version`,
      };
    }

    const outcome = this.ports.registrations.register({
      kind,
      name,
      command: [path],
      manifest: [path, "manifest"],
      source: "user",
    });

    if (outcome.status === "refused") {
      return { status: "failed", message: outcome.reason };
    }

    return {
      status: "done",
      warnings:
        judgement === "previous"
          ? [
              `${path} speaks the previous protocol ${manifest.protocol}: install ${manifest.install}`,
            ]
          : [],
      line: `registered ${kind} ${name}: ${outcome.path}`,
    };
  }

  private locate(program: string): string {
    if (program.includes("/")) {
      return program;
    }

    const found = this.ports.located.locate(program);

    if (found === null) {
      throw new InvalidRequest([`${program} was not found on PATH`]);
    }

    return found;
  }
}
