import { afterEach, describe, expect, it } from "vitest";
import { attachedCoreListeners, bridge, disposeRoots } from "../app-harness";

async function sources() {
  const { SetupSource } = await import("../../src/setup-source");
  const { getCurrentWebviewWindow } = await import(
    "@tauri-apps/api/webviewWindow"
  );

  return { setupSource: new SetupSource(), getCurrentWebviewWindow };
}

function held() {
  let release: (value: unknown) => void = () => {};
  const gate = new Promise((resolve) => {
    release = resolve;
  });

  bridge.invoke = () => gate;

  return { release: (value: unknown) => release(value) };
}

describe("attachedCoreListeners", () => {
  afterEach(() => {
    disposeRoots();
  });

  it("a_held_setup_survey_listener_is_not_counted", async () => {
    const { setupSource } = await sources();
    const hold = held();
    const survey = setupSource.survey(false, () => {});

    expect(bridge.listeners.get("core-event")?.size).toBe(1);
    expect(attachedCoreListeners()).toBe(0);

    hold.release(undefined);
    await survey.catch(() => undefined);

    expect(bridge.listeners.get("core-event")?.size ?? 0).toBe(0);
    expect(attachedCoreListeners()).toBe(0);
  });

  it("a_window_listener_is_counted_while_a_setup_survey_is_held", async () => {
    const { setupSource, getCurrentWebviewWindow } = await sources();
    const hold = held();

    await getCurrentWebviewWindow().listen("core-event", () => {});

    const survey = setupSource.survey(false, () => {});

    expect(bridge.listeners.get("core-event")?.size).toBe(2);
    expect(attachedCoreListeners()).toBe(1);

    hold.release(undefined);
    await survey.catch(() => undefined);

    expect(attachedCoreListeners()).toBe(1);
  });
});
