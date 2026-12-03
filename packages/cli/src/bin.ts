#!/usr/bin/env node
import { nodeIo, run, stopEverything } from "./cli.js";

for (const [signal, code] of [
  ["SIGINT", 130],
  ["SIGTERM", 143],
] as const) {
  process.on(signal, () => {
    void stopEverything(code).then(() => process.exit(code));
  });
}

process.exitCode = await run(process.argv.slice(2), nodeIo());
