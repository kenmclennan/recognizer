import { InvalidRequest } from "../invalid-request.js";

export const NO_SENSORS_REGISTERED =
  "no sensors are registered: register one with recognizer plugin register <program|path>";

export const NO_DESCRIBER_REGISTERED =
  "no describer is registered: install a describer plugin and register it with recognizer plugin register <program|path>";

export class RequestedSensors {
  constructor(private readonly requested: "all" | readonly string[]) {}

  from<S extends { readonly name: string }>(registered: readonly S[]): S[] {
    const requested = this.requested;

    if (requested !== "all" && requested.includes("duplication")) {
      throw new InvalidRequest([
        "duplication is not a sensor: the structure sensor checks it, set under sensors.structure.duplication",
      ]);
    }

    if (registered.length === 0) {
      throw new InvalidRequest([NO_SENSORS_REGISTERED]);
    }

    if (requested === "all") {
      return [...registered];
    }

    const names = registered.map((one) => one.name);
    const unknown = requested.filter((name) => !names.includes(name));

    if (unknown.length > 0) {
      throw new InvalidRequest([
        ...unknown.map((name) => `no such sensor: ${name}`),
        `registered sensors: ${names.join(", ")}`,
      ]);
    }

    return registered.filter((one) => requested.includes(one.name));
  }
}
