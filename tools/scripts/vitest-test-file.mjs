import { expect } from "vitest";

process.env.RECOGNIZER_TEST_FILE = expect.getState().testPath ?? "unknown";
