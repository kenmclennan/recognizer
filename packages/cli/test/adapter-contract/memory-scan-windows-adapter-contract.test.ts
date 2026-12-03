import * as Core from "@recognizer/core";
import { describe, expect, it } from "vitest";
import * as CoreSource from "../../../core/src/index.js";
import { MemoryScanWindowsAdapter } from "../../src/adapters/memory/memory-scan-windows-adapter.js";
import { FakeScanWindows } from "../support/index.js";

interface Model<W> {
  readonly RepositoryRoot: { of(text: string): { readonly value: string } };
  readonly ScanWindow: { empty(): W };
}

interface Windows<W> {
  find(key: { readonly value: string }): { held: boolean; window?: W };
  get(key: { readonly value: string }): W;
  put(key: { readonly value: string }, window: W): void;
  drop(key: { readonly value: string }): void;
}

class Roots {
  private next = 0;

  text(): string {
    this.next += 1;

    return `/work/repository-${this.next}`;
  }
}

function suite<W>(
  title: string,
  make: () => Windows<W>,
  model: Model<W>,
): void {
  describe(title, () => {
    it("a key never put is not held and reads as an empty window", () => {
      const windows = make();
      const root = model.RepositoryRoot.of(new Roots().text());

      expect(windows.find(root)).toEqual({ held: false });
      expect(windows.get(root)).toEqual(model.ScanWindow.empty());
    });

    it("a put window is held under an equal key and gone once dropped", () => {
      const windows = make();
      const text = new Roots().text();
      const window = model.ScanWindow.empty();

      windows.put(model.RepositoryRoot.of(text), window);

      expect(windows.find(model.RepositoryRoot.of(text))).toEqual({
        held: true,
        window,
      });
      expect(windows.get(model.RepositoryRoot.of(text))).toBe(window);

      windows.drop(model.RepositoryRoot.of(text));

      expect(windows.find(model.RepositoryRoot.of(text))).toEqual({
        held: false,
      });
    });
  });
}

suite(
  "ScanWindowRepository contract (fake)",
  () => new FakeScanWindows<CoreSource.RepositoryRoot>(),
  CoreSource,
);

suite(
  "ScanWindowRepository contract (real adapter)",
  () => new MemoryScanWindowsAdapter<Core.RepositoryRoot>(),
  Core,
);
