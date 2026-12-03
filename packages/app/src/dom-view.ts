import type { AppView } from "./app-root";
import { TimerScheduler } from "./bar-hover";
import { commitsSource } from "./commits-source";
import type { EditorPort } from "./editor-port";
import { showEmpty } from "./empty-view";
import { showExplorer } from "./explorer";
import type { FooterView } from "./footer-view";
import { showHolding } from "./holding-view";
import { showMessage } from "./message-view";
import type { ResponsibilitiesPort } from "./responsibilities-port";
import { showOpen } from "./scan-open-view";
import { openSettingsModal } from "./settings-modal-view";
import { openSetupModal } from "./setup-modal-view";
import { viewsSource } from "./views-source";
import { visualisationSource } from "./visualisation-source";
import type { WindowPort } from "./window-port";

export type ViewSources = {
  editor: EditorPort;
  responsibilities: ResponsibilitiesPort;
  window: WindowPort;
};

export function domViewOver(
  content: HTMLElement,
  footer: FooterView,
  sources: ViewSources,
): AppView {
  return {
    footer,
    clear: () => content.replaceChildren(),
    showEmpty: (choose) => showEmpty(content, choose),
    showMessage: (text, isError) => showMessage(content, text, isError),
    showHolding: (stop, line) => showHolding(content, stop, line),
    showOpen: (actions) => showOpen(content, actions),
    showExplorer: (request) =>
      showExplorer(
        content,
        request.loaded,
        request.folderName,
        (text) => footer.setCount(text),
        viewsSource,
        (input) => footer.post(input),
        request.carried,
        new TimerScheduler(),
        localStorage,
        sources.editor,
        sources.responsibilities,
        sources.window,
        request.scanHost,
        (id) => footer.withdraw(id),
        request.onKeys,
        request.comparisons,
        commitsSource,
        request.openSettings,
        request.openSetup,
        Intl.DateTimeFormat().resolvedOptions().timeZone,
        visualisationSource,
      ),
    openSettings: openSettingsModal,
    openSetup: openSetupModal,
  };
}
