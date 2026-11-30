import { describe, expect, it, vi } from "vitest";
import { bindBridge, bridge, createBridge } from "../app-harness";

describe("a bound bridge", () => {
  it("each_bound_bridge_answers_only_its_own_import", async () => {
    const a = createBridge();
    const b = createBridge();

    a.invoke = async () => "A";
    b.invoke = async () => "B";

    bindBridge(a);
    vi.resetModules();

    const first = await import("@tauri-apps/api/core");

    bindBridge(b);
    vi.resetModules();

    const second = await import("@tauri-apps/api/core");

    bindBridge(bridge);

    expect(await first.invoke("x")).toBe("A");
    expect(await second.invoke("x")).toBe("B");
  });

  it("a_listener_added_through_a_bound_bridge_lands_only_in_that_bridge", async () => {
    const a = createBridge();
    const b = createBridge();

    bindBridge(a);
    vi.resetModules();

    const forA = await import("@tauri-apps/api/event");

    await forA.listen("core-event", () => {});

    bindBridge(b);
    vi.resetModules();

    const forB = await import("@tauri-apps/api/event");

    await forB.listen("core-event", () => {});
    await forB.listen("core-event", () => {});

    bindBridge(bridge);

    expect(a.listeners.get("core-event")?.size).toBe(1);
    expect(b.listeners.get("core-event")?.size).toBe(2);
  });
});
