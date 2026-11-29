import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { requireBuilt } from "../../../tools/scripts/ensure-built.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

export default function setup() {
  requireBuilt(REPO);
}
