import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import "./style.css";
import { composeApp, RealAppTimers } from "./app-root";
import { domViewOver } from "./dom-view";
import { EditorSource } from "./editor-source";
import { buildFooter } from "./footer-view";
import { RepositorySource } from "./repository-source";
import { ResponsibilitiesSource } from "./responsibilities-source";
import { SettingsModalSource } from "./settings-modal-source";
import { SetupSource } from "./setup-source";
import { WindowSource } from "./window-source";

const content = document.getElementById("content") as HTMLElement;
const footer = buildFooter(document.getElementById("footer") as HTMLElement);

const editor = new EditorSource();

const domView = domViewOver(content, footer, {
  editor,
  responsibilities: new ResponsibilitiesSource(),
  window: new WindowSource(),
});

const app = composeApp(
  domView,
  {
    repository: new RepositorySource(),
    setup: new SetupSource(),
    editor,
    settings: new SettingsModalSource(),
  },
  new RealAppTimers(),
);

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
    event.preventDefault();
    app.toggleTree();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.metaKey && event.key === ",") {
    event.preventDefault();
    app.openSettings();
  }
});

void getCurrentWebviewWindow().listen("settings-changed", () =>
  app.refreshResponsibilities(),
);
void getCurrentWebviewWindow().listen("open-in-editor", () =>
  app.openSelectedInEditor(),
);
void getCurrentWebviewWindow().listen("view-link", () => app.openLinkedView());
