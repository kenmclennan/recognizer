export class RunVerdict {
  private constructor(
    readonly status: "ok" | "warn" | "fail",
    reason?: string,
  ) {
    if (reason !== undefined) {
      this.reason = reason;
    }
  }

  readonly reason?: string;

  static ok(): RunVerdict {
    return new RunVerdict("ok");
  }

  static warn(reason: string): RunVerdict {
    return new RunVerdict("warn", reason);
  }

  static fail(reason: string): RunVerdict {
    return new RunVerdict("fail", reason);
  }

  result(name: string): {
    name: string;
    status: "ok" | "warn" | "fail";
    reason?: string;
  } {
    return this.reason === undefined
      ? { name, status: this.status }
      : { name, status: this.status, reason: this.reason };
  }
}
