import type { Io } from "../../src/cli.js";
import { errorText } from "../../src/errors.js";
import type { HistoryOps } from "../../src/serve/history-ops.js";
import { quiet } from "../../src/serve/quiet.js";
import { DiskHistoryOps } from "./disk-history-ops.js";

export const historyIo: { current: Io | null } = { current: null };

export class InProcessHistoryChannel {
  private ops: HistoryOps | undefined;

  async call(op: string, args: Record<string, unknown>): Promise<unknown> {
    if (historyIo.current === null) {
      throw new Error("no history io is installed");
    }

    this.ops ??= new DiskHistoryOps(quiet(historyIo.current));

    try {
      return await this.ops.run(op, args);
    } catch (error) {
      throw new Error(errorText(error));
    }
  }

  async close(): Promise<void> {}
}

export const historyChannelModule = { HistoryChannel: InProcessHistoryChannel };
