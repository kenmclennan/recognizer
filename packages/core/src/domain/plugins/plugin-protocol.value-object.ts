export type ProtocolJudgement = "current" | "previous" | "unsupported";

export class PluginProtocol {
  constructor(readonly current: number) {}

  judge(spoken: number): ProtocolJudgement {
    if (spoken === this.current) {
      return "current";
    }

    return this.current > 1 && spoken === this.current - 1
      ? "previous"
      : "unsupported";
  }

  supportedRange(): string {
    return this.current > 1
      ? `protocols ${this.current - 1} and ${this.current}`
      : `protocol ${this.current}`;
  }

  unsupportedMessage(program: string, spoken: number, install: string): string {
    return `${program} speaks protocol ${spoken} and recognizer supports ${this.supportedRange()}: install ${install}`;
  }
}
