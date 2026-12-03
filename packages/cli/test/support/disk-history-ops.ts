import type { Io } from "../../src/cli.js";
import { CompositionRoot } from "../../src/composition-root.js";
import { HistoryOps } from "../../src/serve/history-ops.js";

export class DiskHistoryOps extends HistoryOps {
  constructor(io: Io) {
    super(io, new CompositionRoot().historyReads());
  }
}
