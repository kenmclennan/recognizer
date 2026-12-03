import { type FindingsRepository, UnitCache } from "@recognizer/core";

export class NoUnitCacheAdapter
  implements Pick<FindingsRepository, "readUnitCache" | "writeUnitCache">
{
  readUnitCache(): { cache: UnitCache; problem: null } {
    return { cache: UnitCache.empty(), problem: null };
  }

  writeUnitCache(): { problem: null } {
    return { problem: null };
  }
}
