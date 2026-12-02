import type { PluginPorts } from "../../../domain/plugins/plugin-ports.port.js";
import type {
  UnregisterPlugin,
  UnregisterPluginRequest,
  UnregisterPluginResult,
} from "./unregister-plugin.port.js";

export type UnregisterPluginPorts = Pick<PluginPorts, "registrations">;

export class UnregisterPluginUseCase implements UnregisterPlugin {
  constructor(private readonly ports: UnregisterPluginPorts) {}

  unregister(request: UnregisterPluginRequest): UnregisterPluginResult {
    const { name } = request;
    const outcome = this.ports.registrations.unregister(name, request.kind);

    switch (outcome.status) {
      case "removed":
        return {
          status: "done",
          message: `unregistered ${outcome.kind} ${name}`,
        };
      case "homebrew-only":
        return {
          status: "done",
          message: `${outcome.kind} ${name} has only a Homebrew registration: brew uninstall of its formula removes it`,
        };
      case "not-registered":
        return { status: "failed", message: `${name} is not registered` };
      case "ambiguous":
        return {
          status: "failed",
          message: `${name} is registered as more than one kind (${outcome.kinds.join(", ")}): give --kind`,
        };
    }
  }
}
