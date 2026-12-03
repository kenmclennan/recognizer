import { type CurrentTests, TestsDigest } from "../../src/index.js";

export class FakeCurrentTests implements CurrentTests {
  held: string | null = null;
  unreadable: string | null = null;
  failures = 0;

  digest(): TestsDigest {
    if (this.failures > 0) {
      this.failures -= 1;

      throw new Error("the manifest read timed out");
    }

    if (this.unreadable !== null) {
      return TestsDigest.unreadable(this.unreadable);
    }

    return this.held === null ? TestsDigest.NONE : TestsDigest.of(this.held);
  }
}
