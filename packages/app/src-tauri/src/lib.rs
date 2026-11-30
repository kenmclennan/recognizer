use tauri::menu::{Menu, MenuEvent, MenuItem, Submenu, SubmenuBuilder, WINDOW_SUBMENU_ID};
use tauri::{
    AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};

pub mod config_write;
pub mod core_client;
pub mod editor;
pub mod fs_safe;
mod launch;
pub mod link;
pub mod recent;
pub mod repository;
pub mod responsibilities;
pub mod scan_run;
pub mod sensors;
pub mod shutdown;
pub mod socket;
pub mod tool_runner;
pub mod views;
pub mod windows;

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use core_client::{CoreClient, Sink};
use launch::{launch_for, Launch};
use recent::{open_target, OpenTarget};
use socket::{Drives, Entry, Snapshots};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use windows::{
    canonical_folder, cascade_from, keeps_running, label_number, menu_target, pick_window,
    quit_question, Claim, Route, WindowState, CANCEL, CLOSE_QUESTION, STOP_AND_CLOSE,
    STOP_AND_QUIT,
};

const APP_TITLE: &str = "Recognizer";
const RECENT_PREFIX: &str = "recent:";

fn open_window(app: &AppHandle, label: &str, title: &str) -> tauri::Result<WebviewWindow> {
    let anchor = cascade_anchor(app);

    let mut builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title(title)
        .inner_size(960.0, 640.0);

    if let Some((x, y)) = anchor {
        builder = builder.position(x, y);
    }

    builder.build()
}

fn cascade_anchor(app: &AppHandle) -> Option<(f64, f64)> {
    let open: Vec<String> = app
        .webview_windows()
        .into_keys()
        .filter(|label| label_number(label) > 0)
        .collect();
    let order = app.state::<WindowState>().order();
    let previous = app.get_webview_window(&pick_window(&order, &open)?)?;
    let scale = previous.scale_factor().ok()?;
    let position = previous.outer_position().ok()?.to_logical::<f64>(scale);

    Some(cascade_from((position.x, position.y)))
}

fn folder_title(folder: &Path) -> String {
    folder
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| APP_TITLE.to_string())
}

fn title_for(folder: Option<PathBuf>) -> String {
    folder
        .map(|folder| folder_title(&folder))
        .unwrap_or_else(|| APP_TITLE.to_string())
}

fn focus_label(app: &AppHandle, label: &str) {
    if let Some(window) = app.get_webview_window(label) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn deliver_view(app: &AppHandle, label: &str, view: Option<&str>) {
    if let Some(view) = view {
        app.state::<WindowState>().set_pending_view(label, view);

        let _ = app.emit_to(label, "view-link", ());
    }
}

fn open_folder(app: &AppHandle, folder: Option<&Path>, view: Option<&str>) -> Result<(), String> {
    let state = app.state::<WindowState>();
    let label = state.next_label();

    let Some(folder) = folder else {
        return open_window(app, &label, APP_TITLE)
            .map(|_| ())
            .map_err(|error| error.to_string());
    };

    let canonical = canonical_folder(folder)?;

    remember(app, &canonical);

    if let Claim::HeldBy(other) = state.claim(&label, &canonical) {
        state.closed(&label);
        focus_label(app, &other);
        deliver_view(app, &other, view);

        return Ok(());
    }

    if let Some(view) = view {
        state.set_pending_view(&label, view);
    }

    open_window(app, &label, &folder_title(&canonical))
        .map(|_| ())
        .map_err(|error| {
            state.closed(&label);

            error.to_string()
        })
}

fn spawn_open_folder(app: &AppHandle, folder: Option<PathBuf>) {
    let app = app.clone();

    std::thread::spawn(move || {
        if let Err(error) = open_folder(&app, folder.as_deref(), None) {
            eprintln!("recognizer: could not open a window: {error}");
        }
    });
}

fn spawn_open_window(app: &AppHandle) {
    spawn_open_folder(app, None);
}

fn take_folder(app: &AppHandle, label: &str, folder: &Path) -> Result<(), String> {
    let state = app.state::<WindowState>();
    let canonical = canonical_folder(folder)?;

    if state.folder_of(label).is_some() {
        return open_folder(app, Some(&canonical), None);
    }

    remember(app, &canonical);

    match state.claim(label, &canonical) {
        Claim::HeldBy(other) => focus_label(app, &other),
        Claim::Assigned => {
            if let Some(window) = app.get_webview_window(label) {
                let _ = window.set_title(&title_for(state.folder_of(label)));
            }

            let _ = app.emit_to(label, "folder-assigned", ());
        }
    }

    Ok(())
}

fn open_chosen(app: &AppHandle, folder: &Path) -> Result<(), String> {
    let focused = focused_label(app);
    let has_folder = focused
        .as_deref()
        .map(|label| app.state::<WindowState>().folder_of(label).is_some())
        .unwrap_or(false);

    match open_target(focused.as_deref(), has_folder) {
        OpenTarget::AssignTo(label) => take_folder(app, &label, folder),
        OpenTarget::NewWindow => open_folder(app, Some(folder), None),
    }
}

fn choose_for(app: &AppHandle, label: &str) -> Result<(), String> {
    match app.dialog().file().blocking_pick_folder() {
        None => Ok(()),
        Some(chosen) => {
            let path = chosen.into_path().map_err(|error| error.to_string())?;

            take_folder(app, label, &path)
        }
    }
}

fn focused_target(app: &AppHandle) -> OpenTarget {
    let focused = focused_label(app);
    let has_folder = focused
        .as_deref()
        .map(|label| app.state::<WindowState>().folder_of(label).is_some())
        .unwrap_or(false);

    open_target(focused.as_deref(), has_folder)
}

fn choose_and_open(app: &AppHandle) {
    let picked = match focused_target(app) {
        OpenTarget::NewWindow => rfd::FileDialog::new().pick_folder(),
        OpenTarget::AssignTo(label) => {
            let dialog = app.dialog().file();
            let dialog = match app.get_webview_window(&label) {
                Some(window) => dialog.set_parent(&window),
                None => dialog,
            };

            match dialog
                .blocking_pick_folder()
                .map(|chosen| chosen.into_path())
            {
                Some(Ok(path)) => Some(path),
                Some(Err(error)) => {
                    eprintln!("recognizer: could not open the folder: {error}");

                    None
                }
                None => None,
            }
        }
    };

    if let Some(path) = picked {
        if let Err(error) = open_chosen(app, &path) {
            eprintln!("recognizer: could not open the folder: {error}");
        }
    }
}

fn recent_call(core: &CoreClient, op: &str, folder: Option<&Path>) -> Result<Vec<PathBuf>, String> {
    let args = match folder {
        Some(folder) => serde_json::json!({ "folder": folder.to_string_lossy() }),
        None => serde_json::json!({}),
    };
    let reply = core.call("recent", None, &format!("recent.folders.{op}"), args)?;

    service_reply(&reply)?;

    Ok(folders_of(&reply).into_iter().map(PathBuf::from).collect())
}

fn folders_of(reply: &serde_json::Value) -> Vec<String> {
    service_reply(reply)
        .ok()
        .and_then(|ok| ok.get("folders"))
        .and_then(serde_json::Value::as_array)
        .map(|folders| {
            folders
                .iter()
                .filter_map(serde_json::Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

fn update_recent(app: &AppHandle, op: &str, folder: Option<&Path>) {
    let core = app.state::<CoreClient>().inner().clone();

    match recent_call(&core, op, folder) {
        Ok(list) => rebuild_menu(app, list),
        Err(error) => eprintln!("recognizer: could not save the recent folders: {error}"),
    }
}

fn remember(app: &AppHandle, folder: &Path) {
    update_recent(app, "record", Some(folder));
}

fn rebuild_menu(app: &AppHandle, recent: Vec<PathBuf>) {
    let handle = app.clone();

    let _ = app.run_on_main_thread(move || match build_menu(&handle, &recent) {
        Ok(menu) => {
            let _ = handle.set_menu(menu);
        }
        Err(error) => eprintln!("recognizer: could not rebuild the menu: {error}"),
    });
}

fn load_recent_menu(app: &AppHandle) {
    let core = app.state::<CoreClient>().inner().clone();

    match recent_call(&core, "read", None) {
        Ok(list) => rebuild_menu(app, list),
        Err(error) => eprintln!("recognizer: could not read the recent folders: {error}"),
    }
}

fn open_recent(app: &AppHandle, folder: &Path) {
    match canonical_folder(folder) {
        Ok(_) => {
            if let Err(error) = open_chosen(app, folder) {
                eprintln!("recognizer: could not open the folder: {error}");
            }
        }
        Err(message) => {
            update_recent(app, "forget", Some(folder));
            refuse(app, &message);
        }
    }
}

fn clear_recent(app: &AppHandle) {
    update_recent(app, "clear", None);
}

fn recent_submenu(app: &AppHandle, list: &[PathBuf]) -> tauri::Result<Submenu<tauri::Wry>> {
    let mut builder = SubmenuBuilder::new(app, "Open Recent");

    for (folder, label) in list.iter().zip(recent::labels(list)) {
        let id = format!("{RECENT_PREFIX}{}", folder.to_string_lossy());
        let item = MenuItem::with_id(app, id, label, true, None::<&str>)?;

        builder = builder.item(&item);
    }

    let clear = MenuItem::with_id(
        app,
        "recent-clear",
        "Clear Menu",
        !list.is_empty(),
        None::<&str>,
    )?;

    builder.separator().item(&clear).build()
}

fn focused_label(app: &AppHandle) -> Option<String> {
    let windows = app.webview_windows();
    let focused = windows
        .values()
        .find(|window| window.is_focused().unwrap_or(false))
        .map(|window| window.label().to_string());
    let open: Vec<String> = windows.into_keys().collect();

    menu_target(
        focused.as_deref(),
        &app.state::<WindowState>().order(),
        &open,
    )
}

struct AppSource {
    app: AppHandle,
}

impl socket::Source for AppSource {
    fn entries(&self) -> Vec<Entry> {
        let windows = self.app.state::<WindowState>();
        let snapshots = self.app.state::<Snapshots>();

        windows
            .folders()
            .into_iter()
            .map(|(label, folder)| Entry {
                state: snapshots.get(&label),
                label,
                folder,
            })
            .collect()
    }

    fn drive(&self, label: &str, request: serde_json::Value) -> Result<serde_json::Value, String> {
        let drives = self.app.state::<Drives>();
        let (number, receiver) = drives.register(label);
        let mut payload = request;

        payload["request"] = serde_json::json!(number);

        if let Err(error) = self.app.emit_to(label, "window-drive", payload) {
            drives.closed(label);

            return Err(format!("{label} could not be reached: {error}"));
        }

        drives.wait(label, number, &receiver, socket::DRIVE_WAIT)
    }
}

fn start_signal_listener(app: &AppHandle) {
    let handle = app.clone();

    let listening = shutdown::listen(move || {
        let state = handle.state::<WindowState>();
        let core = handle.state::<CoreClient>();

        shutdown::stop_for_signal(
            core.runs(),
            core.setups(),
            || core.shutdown(&state.folder_paths()),
            || state.confirm_quit(),
            || handle.exit(0),
        );
    });

    if let Err(error) = listening {
        eprintln!("recognizer: signal handling is not available: {error}");
    }
}

fn start_socket(app: &AppHandle) -> Option<socket::Server> {
    let started = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())
        .and_then(|dir| {
            socket::socket_path(&dir, std::env::var(socket::SOCKET_ENV).ok().as_deref())
        })
        .and_then(|path| socket::Server::start(&path, Arc::new(AppSource { app: app.clone() })));

    match started {
        Ok(server) => Some(server),
        Err(error) => {
            eprintln!("recognizer: the app socket is not available: {error}");

            None
        }
    }
}

fn service_problem(reply: &serde_json::Value) -> Result<&serde_json::Value, String> {
    match reply.pointer("/ok/problem") {
        Some(serde_json::Value::Null) => Ok(reply),
        Some(serde_json::Value::String(problem)) => Err(problem.clone()),
        _ => Err(["/unavailable/hint", "/unavailable/reason", "/error"]
            .iter()
            .find_map(|pointer| reply.pointer(pointer).and_then(serde_json::Value::as_str))
            .unwrap_or("the service could not check the settings")
            .to_string()),
    }
}

fn service_reply(reply: &serde_json::Value) -> Result<&serde_json::Value, String> {
    match reply.get("ok") {
        Some(value) => Ok(value),
        None => Err(["/unavailable/hint", "/unavailable/reason", "/error"]
            .iter()
            .find_map(|pointer| reply.pointer(pointer).and_then(serde_json::Value::as_str))
            .unwrap_or("the service could not answer")
            .to_string()),
    }
}

fn service_settings(reply: &serde_json::Value) -> Result<serde_json::Value, String> {
    service_problem(reply)?
        .pointer("/ok/settings")
        .cloned()
        .ok_or_else(|| "the service answered without settings".to_string())
}

fn read_with(core: &CoreClient, with_model_default: bool) -> Result<serde_json::Value, String> {
    let reply = core.call(
        "settings",
        None,
        "settings.read",
        serde_json::json!({ "with_model_default": with_model_default }),
    )?;

    service_settings(&reply)
}

fn launch_in_editor(app: &AppHandle, target: &Path, line: Option<u32>) -> Result<(), String> {
    let core = app.state::<CoreClient>().inner().clone();
    let settings = read_with(&core, false)?;
    let editor = settings
        .pointer("/editor")
        .and_then(serde_json::Value::as_str)
        .unwrap_or("");

    editor::launch(editor, target, line)
}

fn focus_latest(app: &AppHandle) {
    let open: Vec<String> = app
        .webview_windows()
        .into_keys()
        .filter(|label| label_number(label) > 0)
        .collect();
    let order = app.state::<WindowState>().order();

    match pick_window(&order, &open) {
        Some(label) => focus_label(app, &label),
        None => spawn_open_window(app),
    }
}

fn handle_second_launch(app: &AppHandle, args: Vec<String>, cwd: String) {
    match launch_for(args.into_iter().skip(1), Path::new(&cwd)) {
        Launch::Window {
            folder: Some(folder),
        } => spawn_open_folder(app, Some(folder)),
        Launch::Link { .. } => {}
        _ => focus_latest(app),
    }
}

fn refuse_link(app: &AppHandle, message: &str) {
    eprintln!("recognizer: link refused: {message}");

    refuse(app, &format!("The link was refused: {message}"));
}

fn refuse(app: &AppHandle, message: &str) {
    let message = message.to_string();
    let shown = app.clone();

    app.state::<WindowState>().dialog_opened();

    let scheduled = app.run_on_main_thread(move || {
        let closed = shown.clone();

        shown
            .dialog()
            .message(message)
            .title(APP_TITLE)
            .kind(MessageDialogKind::Error)
            .show(move |_| link_dialog_closed(&closed));
    });

    if scheduled.is_err() {
        link_dialog_closed(app);
    }
}

fn link_dialog_closed(app: &AppHandle) {
    app.state::<WindowState>().dialog_closed();

    let documents = app
        .webview_windows()
        .into_keys()
        .any(|label| label_number(&label) > 0);

    if !documents && !cfg!(target_os = "macos") {
        app.exit(0);
    }
}

fn route_link(app: &AppHandle, url: &str) -> Result<(), String> {
    let link = link::parse(url)?;
    let checks = views::CoreViews::new(app.state::<CoreClient>().inner().clone());
    let folder = link::validate(&link, &checks)?;

    match app.state::<WindowState>().route(&folder) {
        Route::Existing(label) => {
            remember(app, &folder);
            focus_label(app, &label);
            deliver_view(app, &label, link.view.as_deref());

            Ok(())
        }
        Route::New => open_folder(app, Some(&folder), link.view.as_deref()),
    }
}

fn handle_link(app: &AppHandle, url: &str) {
    let app = app.clone();
    let url = url.to_string();

    std::thread::spawn(move || {
        if let Err(message) = route_link(&app, &url) {
            refuse_link(&app, &message);
        }
    });
}

fn handle_menu(app: &AppHandle, event: MenuEvent) {
    match event.id().as_ref() {
        "new-window" => spawn_open_window(app),
        "open-folder" => {
            let app = app.clone();

            std::thread::spawn(move || choose_and_open(&app));
        }
        "recent-clear" => {
            let app = app.clone();

            std::thread::spawn(move || clear_recent(&app));
        }
        id if id.starts_with(RECENT_PREFIX) => {
            let folder = PathBuf::from(&id[RECENT_PREFIX.len()..]);
            let app = app.clone();

            std::thread::spawn(move || open_recent(&app, &folder));
        }
        "rescan" => {
            if let Some(label) = focused_label(app) {
                let _ = app.emit_to(label, "rescan", ());
            }
        }
        "settings" => {
            if let Some(label) = focused_label(app) {
                let _ = app.emit_to(label, "open-settings", ());
            }
        }
        "open-in-editor" => {
            if let Some(label) = focused_label(app) {
                let _ = app.emit_to(label, "open-in-editor", ());
            }
        }
        "open-folder-in-editor" => {
            let folder =
                focused_label(app).and_then(|label| app.state::<WindowState>().folder_of(&label));

            if let Some(folder) = folder {
                if let Err(error) = launch_in_editor(app, &folder, None) {
                    eprintln!("recognizer: could not open the editor: {error}");
                }
            }
        }
        "quit" => app.exit(0),
        _ => {}
    }
}

fn handle_window_event(window: &tauri::Window, event: &WindowEvent) {
    let state = window.app_handle().state::<WindowState>();

    match event {
        WindowEvent::Focused(true) => state.focused(window.label()),
        WindowEvent::CloseRequested { api, .. } => {
            if window
                .app_handle()
                .state::<CoreClient>()
                .in_progress(window.label())
            {
                api.prevent_close();
                ask_to_close(window);
            }
        }
        WindowEvent::Destroyed => {
            state.closed(window.label());
            window
                .app_handle()
                .state::<Snapshots>()
                .closed(window.label());
            window.app_handle().state::<Drives>().closed(window.label());
            window
                .app_handle()
                .state::<CoreClient>()
                .window_closed(window.label());
        }
        _ => {}
    }
}

fn ask_to_close(window: &tauri::Window) {
    let app = window.app_handle().clone();
    let label = window.label().to_string();
    let state = app.state::<WindowState>();

    if !state.begin_asking(&label) {
        return;
    }

    state.dialog_opened();

    let asked = window.clone();
    let scheduled = app.run_on_main_thread({
        let app = app.clone();

        move || {
            let answered = asked.clone();

            app.dialog()
                .message(CLOSE_QUESTION)
                .title(APP_TITLE)
                .kind(MessageDialogKind::Warning)
                .parent(&asked)
                .buttons(MessageDialogButtons::OkCancelCustom(
                    STOP_AND_CLOSE.to_string(),
                    CANCEL.to_string(),
                ))
                .show(move |stop| {
                    let app = answered.app_handle().clone();

                    app.state::<WindowState>().end_asking(answered.label());
                    app.state::<WindowState>().dialog_closed();

                    if stop {
                        app.state::<CoreClient>().stop_window(answered.label());
                        let _ = answered.destroy();
                    }
                });
        }
    });

    if scheduled.is_err() {
        state.end_asking(&label);
        state.dialog_closed();
    }
}

fn ask_to_quit(app: &AppHandle, count: usize) {
    let state = app.state::<WindowState>();

    if !state.begin_quit_question() {
        return;
    }

    state.dialog_opened();

    let scheduled = app.run_on_main_thread({
        let app = app.clone();

        move || {
            let answered = app.clone();

            app.dialog()
                .message(quit_question(count))
                .title(APP_TITLE)
                .kind(MessageDialogKind::Warning)
                .buttons(MessageDialogButtons::OkCancelCustom(
                    STOP_AND_QUIT.to_string(),
                    CANCEL.to_string(),
                ))
                .show(move |stop| {
                    let state = answered.state::<WindowState>();

                    state.end_quit_question();
                    state.dialog_closed();

                    if stop {
                        let core = answered.state::<CoreClient>();

                        shutdown::stop_for_signal(
                            core.runs(),
                            core.setups(),
                            || core.shutdown(&state.folder_paths()),
                            || state.confirm_quit(),
                            || answered.exit(0),
                        );
                    }
                });
        }
    });

    if scheduled.is_err() {
        state.end_quit_question();
        state.dialog_closed();
    }
}

fn build_menu(app: &AppHandle, recent: &[PathBuf]) -> tauri::Result<Menu<tauri::Wry>> {
    let quit = MenuItem::with_id(
        app,
        "quit",
        format!("Quit {APP_TITLE}"),
        true,
        Some("CmdOrCtrl+Q"),
    )?;
    let new_window = MenuItem::with_id(app, "new-window", "New Window", true, Some("CmdOrCtrl+N"))?;
    let open = MenuItem::with_id(app, "open-folder", "Open...", true, Some("CmdOrCtrl+O"))?;
    let recent = recent_submenu(app, recent)?;
    let rescan = MenuItem::with_id(app, "rescan", "Rescan", true, Some("CmdOrCtrl+R"))?;
    let open_in_editor = MenuItem::with_id(
        app,
        "open-in-editor",
        "Open in Editor",
        true,
        Some("CmdOrCtrl+Shift+E"),
    )?;
    let open_folder_in_editor = MenuItem::with_id(
        app,
        "open-folder-in-editor",
        "Open Folder in Editor",
        true,
        Some("CmdOrCtrl+Shift+O"),
    )?;
    let settings_item =
        MenuItem::with_id(app, "settings", "Settings...", true, Some("CmdOrCtrl+,"))?;
    let application = SubmenuBuilder::new(app, APP_TITLE)
        .about(None)
        .separator()
        .item(&settings_item)
        .separator()
        .hide()
        .hide_others()
        .show_all()
        .separator()
        .item(&quit)
        .build()?;
    let file = SubmenuBuilder::new(app, "File")
        .item(&new_window)
        .item(&open)
        .item(&recent)
        .item(&rescan)
        .separator()
        .item(&open_in_editor)
        .item(&open_folder_in_editor)
        .separator()
        .close_window()
        .build()?;
    let edit = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;
    let window = SubmenuBuilder::with_id(app, WINDOW_SUBMENU_ID, "Window")
        .minimize()
        .maximize()
        .separator()
        .close_window()
        .build()?;

    Menu::with_items(app, &[&application, &file, &edit, &window])
}

fn window_label(window: &WebviewWindow) -> String {
    window.label().to_string()
}

#[tauri::command]
fn window_folder(app: AppHandle, window: WebviewWindow) -> Option<String> {
    app.state::<WindowState>()
        .folder_of(&window_label(&window))
        .map(|folder| folder_title(&folder))
}

#[tauri::command]
async fn choose_folder(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let label = window_label(&window);

    tauri::async_runtime::spawn_blocking(move || choose_for(&app, &label))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn read_config_keys(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<config_write::ConfigKeys, String> {
    let folder = app.state::<WindowState>().folder_of(&window_label(&window));
    let label = window_label(&window);
    let core = app.state::<CoreClient>().inner().clone();

    tauri::async_runtime::spawn_blocking(move || {
        config_write::read_config_keys(&core, &label, folder.as_deref())
    })
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
async fn write_repository_config(
    app: AppHandle,
    window: WebviewWindow,
    edits: Vec<config_write::Edit>,
    base_hash: String,
) -> Result<config_write::ConfigWrite, String> {
    let folder = window_folder_path(&app, &window)?;
    let label = window_label(&window);
    let core = app.state::<CoreClient>().inner().clone();

    tauri::async_runtime::spawn_blocking(move || {
        config_write::write_repository_config(&core, &label, &folder, &edits, &base_hash)
    })
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
async fn describer_in_effect(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<repository::DescriberInEffect, String> {
    let folder = window_folder_path(&app, &window)?;
    let label = window_label(&window);
    let core = app.state::<CoreClient>().inner().clone();

    tauri::async_runtime::spawn_blocking(move || {
        repository::describer_in_effect(&core, &label, &folder)
    })
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
async fn core_call(
    app: AppHandle,
    window: WebviewWindow,
    op: String,
    args: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let folder = app.state::<WindowState>().folder_of(&window_label(&window));
    let label = window_label(&window);
    let core = app.state::<CoreClient>().inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if op == "setup.start" {
            let settings = read_with(&core, false)?;
            let model = settings
                .pointer("/setup/model")
                .and_then(serde_json::Value::as_str)
                .unwrap_or("")
                .to_string();

            core.call_setup(&label, folder.as_deref(), args, setup_environment(), &model)
        } else {
            core.call(&label, folder.as_deref(), &op, args)
        }
    })
    .await
    .map_err(|error| error.to_string())?
}

struct WindowSink(AppHandle);

impl Sink for WindowSink {
    fn emit(&self, label: &str, item: &serde_json::Value) {
        let mut stamped = item.clone();

        if let Some(map) = stamped.as_object_mut() {
            map.insert("window".to_string(), serde_json::json!(label));
        }

        let _ = self.0.emit_to(label, core_client::SERVICE_EVENT, stamped);
    }
}

fn setup_environment() -> serde_json::Value {
    let pairs: serde_json::Map<String, serde_json::Value> = tool_runner::runner()
        .environment_pairs()
        .into_iter()
        .map(|(name, value)| (name, serde_json::Value::String(value)))
        .collect();

    serde_json::Value::Object(pairs)
}

#[tauri::command]
fn read_scan_ticks(app: AppHandle, window: WebviewWindow) -> Result<serde_json::Value, String> {
    let folder = window_folder_path(&app, &window)?;
    let core = app.state::<CoreClient>().inner().clone();
    let reply = core.call(
        &window_label(&window),
        Some(&folder),
        "ticks.read",
        serde_json::json!({}),
    )?;

    service_reply(&reply).cloned()
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn write_scan_ticks(
    app: AppHandle,
    window: WebviewWindow,
    describe: bool,
    analysis: Option<bool>,
    ticked: Vec<String>,
    only_view: bool,
    suites: Option<serde_json::Value>,
    folds: Option<Vec<String>>,
) -> Result<(), String> {
    let folder = window_folder_path(&app, &window)?;
    let core = app.state::<CoreClient>().inner().clone();
    let reply = core.call(
        &window_label(&window),
        Some(&folder),
        "ticks.write",
        serde_json::json!({
            "describe": describe,
            "analysis": analysis,
            "ticked": ticked,
            "onlyView": only_view,
            "suites": suites,
            "folds": folds,
        }),
    )?;

    service_reply(&reply).map(|_| ())
}

#[tauri::command]
fn read_settings(app: AppHandle) -> Result<serde_json::Value, String> {
    let core = app.state::<CoreClient>().inner().clone();

    read_with(&core, true)
}

#[tauri::command]
fn write_settings(app: AppHandle, settings: serde_json::Value) -> Result<(), String> {
    let core = app.state::<CoreClient>().inner().clone();
    let reply = core.call(
        "settings",
        None,
        "settings.write",
        serde_json::json!({ "settings": settings }),
    )?;

    service_problem(&reply)?;

    let _ = app.emit("settings-changed", ());

    Ok(())
}

#[tauri::command]
fn read_describing(app: AppHandle) -> Result<serde_json::Value, String> {
    Ok(read_settings(app)?
        .pointer("/describing")
        .cloned()
        .unwrap_or(serde_json::Value::Null))
}

#[tauri::command]
fn open_in_editor(
    app: AppHandle,
    window: WebviewWindow,
    relative: String,
    line: Option<u32>,
) -> Result<(), String> {
    let folder = window_folder_path(&app, &window)?;
    let target = fs_safe::checked_relative_entry(&folder, &relative)?;

    launch_in_editor(&app, &target, line)
}

#[tauri::command]
fn open_folder_in_editor(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let folder = window_folder_path(&app, &window)?;

    launch_in_editor(&app, &folder, None)
}

fn core_ok(reply: serde_json::Value) -> Result<serde_json::Value, String> {
    if let Some(ok) = reply.get("ok") {
        return Ok(ok.clone());
    }

    Err(reply
        .get("error")
        .and_then(serde_json::Value::as_str)
        .unwrap_or("the service did not answer")
        .to_string())
}

#[tauri::command]
async fn adopt_scan(app: AppHandle, window: WebviewWindow) -> Result<serde_json::Value, String> {
    let folder = window_folder_path(&app, &window)?;
    let label = window_label(&window);
    let core = app.state::<CoreClient>().inner().clone();

    tauri::async_runtime::spawn_blocking(move || core.adopt(&label, &folder))
        .await
        .map_err(|error| error.to_string())?
}

fn window_folder_path(app: &AppHandle, window: &WebviewWindow) -> Result<PathBuf, String> {
    app.state::<WindowState>()
        .folder_of(&window_label(window))
        .ok_or_else(|| "this window holds no folder".to_string())
}

static WATCHING: Mutex<Option<HashSet<String>>> = Mutex::new(None);
static WATCHING_RESPONSIBILITIES: Mutex<Option<HashSet<String>>> = Mutex::new(None);
static WATCHING_GIT: Mutex<Option<HashMap<String, u64>>> = Mutex::new(None);
static GIT_GENERATION: AtomicU64 = AtomicU64::new(0);

fn git_watch_continues(held: u64, stored: Option<u64>) -> bool {
    stored == Some(held)
}

#[tauri::command]
fn watch_git(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let folder = window_folder_path(&app, &window)?;
    let label = window_label(&window);
    let held = GIT_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;

    WATCHING_GIT
        .lock()
        .map_err(|error| error.to_string())?
        .get_or_insert_with(HashMap::new)
        .insert(label.clone(), held);

    std::thread::spawn(move || {
        let core = app.state::<CoreClient>().inner().clone();
        let call = |op: &str| {
            core.call(&label, Some(&folder), op, serde_json::json!({}))
                .ok()
                .and_then(|reply| core_ok(reply).ok())
        };

        call("git.begin");

        loop {
            std::thread::sleep(Duration::from_millis(500));

            let stored = WATCHING_GIT
                .lock()
                .ok()
                .and_then(|watching| watching.as_ref().and_then(|map| map.get(&label).copied()));

            if !git_watch_continues(held, stored) || app.get_webview_window(&label).is_none() {
                break;
            }

            let changed = call("git.poll").is_some_and(|polled| polled["changed"] == true);

            if changed && app.emit_to(&label, "git-changed", ()).is_err() {
                break;
            }
        }

        let mut owned = false;

        if let Ok(mut watching) = WATCHING_GIT.lock() {
            if let Some(map) = watching.as_mut() {
                if map.get(&label) == Some(&held) {
                    map.remove(&label);
                    owned = true;
                }
            }
        }

        if owned {
            call("git.end");
        }
    });

    Ok(())
}

#[tauri::command]
async fn unwatch_git(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let label = window_label(&window);
    let folder = window_folder_path(&app, &window)?;

    if let Some(map) = WATCHING_GIT
        .lock()
        .map_err(|error| error.to_string())?
        .as_mut()
    {
        map.remove(&label);
    }

    let core = app.state::<CoreClient>().inner().clone();

    tauri::async_runtime::spawn_blocking(move || {
        let _ = core.call(&label, Some(&folder), "git.end", serde_json::json!({}));
    })
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
fn watch_responsibilities(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let folder = window_folder_path(&app, &window)?;
    let label = window_label(&window);

    let first = WATCHING_RESPONSIBILITIES
        .lock()
        .map_err(|error| error.to_string())?
        .get_or_insert_with(HashSet::new)
        .insert(label.clone());

    if !first {
        return Ok(());
    }

    std::thread::spawn(move || {
        let mut last = responsibilities::snapshot(&folder);

        loop {
            std::thread::sleep(Duration::from_millis(500));

            if app.get_webview_window(&label).is_none() {
                break;
            }

            let next = responsibilities::snapshot(&folder);

            if responsibilities::snapshot_changed(&last, &next) {
                last = next;

                if app.emit_to(&label, "responsibilities-changed", ()).is_err() {
                    break;
                }
            }
        }

        if let Ok(mut watching) = WATCHING_RESPONSIBILITIES.lock() {
            if let Some(set) = watching.as_mut() {
                set.remove(&label);
            }
        }
    });

    Ok(())
}

#[tauri::command]
fn read_recent_views(app: AppHandle, window: WebviewWindow) -> Result<Vec<String>, String> {
    let folder = window_folder_path(&app, &window)?;
    let core = app.state::<CoreClient>().inner().clone();
    let reply = core.call(
        &window_label(&window),
        Some(&folder),
        "recent.views.read",
        serde_json::json!({}),
    )?;

    serde_json::from_value(
        service_reply(&reply)?
            .get("views")
            .cloned()
            .unwrap_or(serde_json::Value::Null),
    )
    .map_err(|error| error.to_string())
}

#[tauri::command]
fn record_recent_view(app: AppHandle, window: WebviewWindow, name: String) -> Result<(), String> {
    let folder = window_folder_path(&app, &window)?;
    let core = app.state::<CoreClient>().inner().clone();
    let reply = core.call(
        &window_label(&window),
        Some(&folder),
        "recent.views.record",
        serde_json::json!({ "name": name }),
    )?;

    service_reply(&reply).map(|_| ())
}

#[tauri::command]
fn publish_window_state(
    app: AppHandle,
    window: WebviewWindow,
    state: serde_json::Value,
) -> Result<(), String> {
    app.state::<Snapshots>()
        .publish(&window_label(&window), state)
}

#[tauri::command]
fn answer_window_drive(
    app: AppHandle,
    request: u64,
    answer: serde_json::Value,
) -> Result<(), String> {
    app.state::<Drives>().answer(request, &answer)
}

#[tauri::command]
async fn view_link(app: AppHandle, window: WebviewWindow, name: String) -> Result<String, String> {
    let folder = window_folder_path(&app, &window)?;
    let checks = views::CoreViews::new(app.state::<CoreClient>().inner().clone());

    tauri::async_runtime::spawn_blocking(move || views::view_link(&folder, &name, &checks))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
fn take_pending_view(app: AppHandle, window: WebviewWindow) -> Option<String> {
    app.state::<WindowState>()
        .take_pending_view(&window_label(&window))
}

#[tauri::command]
fn watch_views(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    let folder = window_folder_path(&app, &window)?;
    let label = window_label(&window);

    let first = WATCHING
        .lock()
        .map_err(|error| error.to_string())?
        .get_or_insert_with(HashSet::new)
        .insert(label.clone());

    if !first {
        return Ok(());
    }

    std::thread::spawn(move || {
        let mut last = views::snapshot(&folder);

        loop {
            std::thread::sleep(Duration::from_millis(500));

            if app.get_webview_window(&label).is_none() {
                break;
            }

            let next = views::snapshot(&folder);

            if views::snapshot_changed(&last, &next) {
                last = next;

                if app.emit_to(&label, "views-changed", ()).is_err() {
                    break;
                }
            }
        }

        if let Ok(mut watching) = WATCHING.lock() {
            if let Some(set) = watching.as_mut() {
                set.remove(&label);
            }
        }
    });

    Ok(())
}

pub fn run() {
    let context = tauri::generate_context!();
    let cwd = std::env::current_dir().unwrap_or_default();

    let (initial, initial_link) = match launch_for(std::env::args().skip(1), &cwd) {
        Launch::Window { folder } => (folder, None),
        Launch::Link { url } => (None, Some(url)),
        Launch::Refuse { text } => {
            eprintln!("{text}");

            std::process::exit(2);
        }
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            handle_second_launch(app, args, cwd)
        }))
        .plugin(tauri_plugin_dialog::init())
        .on_menu_event(handle_menu)
        .on_window_event(handle_window_event)
        .setup(move |app| {
            let handle = app.handle().clone();

            app.manage(WindowState::default());
            let launcher =
                core_client::runner_launcher(tool_runner::runner(), repository::RECOGNIZER_COMMAND);
            let launcher = match handle.path().app_config_dir() {
                Ok(folder) => core_client::with_config_folder(launcher, folder),
                Err(_) => launcher,
            };

            app.manage(CoreClient::new(
                launcher,
                Arc::new(WindowSink(handle.clone())),
            ));
            app.manage(Snapshots::default());
            app.manage(Drives::default());
            app.manage(Mutex::new(start_socket(&handle)));
            start_signal_listener(&handle);
            app.set_menu(build_menu(&handle, &[])?)?;

            let loading = handle.clone();

            std::thread::spawn(move || load_recent_menu(&loading));

            let opened_with = app
                .deep_link()
                .get_current()
                .ok()
                .flatten()
                .and_then(|urls| urls.first().map(|url| url.to_string()))
                .or(initial_link);

            match opened_with {
                Some(url) => handle_link(&handle, &url),
                None if initial.is_some() => spawn_open_folder(&handle, initial),
                None => open_folder(&handle, None, None)?,
            }

            let for_links = handle.clone();

            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    handle_link(&for_links, url.as_str());
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            adopt_scan,
            core_call,
            answer_window_drive,
            choose_folder,
            open_folder_in_editor,
            open_in_editor,
            publish_window_state,
            read_describing,
            read_config_keys,
            read_settings,
            record_recent_view,
            describer_in_effect,
            read_recent_views,
            read_scan_ticks,
            take_pending_view,
            unwatch_git,
            view_link,
            watch_git,
            watch_responsibilities,
            watch_views,
            window_folder,
            write_repository_config,
            write_scan_ticks,
            write_settings,
        ])
        .build(context)
        .expect("error while building the application")
        .run(|app, event| match event {
            #[cfg(target_os = "macos")]
            RunEvent::Reopen {
                has_visible_windows,
                ..
            } => {
                if !has_visible_windows {
                    focus_latest(app);
                }
            }
            RunEvent::ExitRequested { code, api, .. } => {
                let running = app.state::<CoreClient>().in_progress_labels().len()
                    + app.state::<CoreClient>().setups_running();

                if running > 0 && !app.state::<WindowState>().quit_confirmed() {
                    api.prevent_exit();
                    ask_to_quit(app, running);

                    return;
                }

                if keeps_running(
                    code,
                    app.state::<WindowState>().dialogs_open(),
                    cfg!(target_os = "macos"),
                ) {
                    api.prevent_exit();
                }
            }
            RunEvent::Exit => {
                app.state::<CoreClient>().stop_service_and_hand_off();

                if let Some(server) = app
                    .state::<Mutex<Option<socket::Server>>>()
                    .lock()
                    .unwrap()
                    .as_mut()
                {
                    server.shutdown();
                }
            }
            _ => {
                let _ = app;
            }
        });
}

#[cfg(test)]
mod tests {
    use super::{
        folder_title, folders_of, git_watch_continues, service_problem, service_reply,
        service_settings, title_for, APP_TITLE,
    };
    use crate::windows::WindowState;
    use tempfile::TempDir;

    #[test]
    fn service_reply_returns_the_ok_value_even_when_it_is_null() {
        let null = serde_json::json!({ "ok": null });
        let list = serde_json::json!({ "ok": { "folders": [] } });

        assert_eq!(service_reply(&null), Ok(&serde_json::Value::Null));
        assert_eq!(
            service_reply(&list),
            Ok(&serde_json::json!({ "folders": [] }))
        );
    }

    #[test]
    fn service_reply_names_the_unavailable_hint_then_reason_then_error() {
        assert_eq!(
            service_reply(&serde_json::json!({ "unavailable": { "hint": "h" } })),
            Err("h".to_string())
        );
        assert_eq!(
            service_reply(&serde_json::json!({ "unavailable": { "reason": "r" } })),
            Err("r".to_string())
        );
        assert_eq!(
            service_reply(&serde_json::json!({ "error": "e" })),
            Err("e".to_string())
        );
    }

    #[test]
    fn service_reply_falls_back_when_the_reply_says_nothing() {
        assert_eq!(
            service_reply(&serde_json::json!({})),
            Err("the service could not answer".to_string())
        );
    }

    #[test]
    fn recent_folders_of_a_reply_keeps_only_strings() {
        assert_eq!(
            folders_of(&serde_json::json!({ "ok": { "folders": ["/a", "/b"] } })),
            vec!["/a".to_string(), "/b".to_string()]
        );
        assert!(folders_of(&serde_json::json!({ "error": "x" })).is_empty());
    }

    fn read(relative: &str) -> String {
        std::fs::read_to_string(format!("{}/{relative}", env!("CARGO_MANIFEST_DIR"))).unwrap()
    }

    #[test]
    fn the_webview_command_list_holds_core_call_and_none_of_the_removed_commands() {
        let build = read("build.rs");
        let app = read("permissions/app.toml");
        let lib = read("src/lib.rs");
        let handlers = lib
            .split("generate_handler![")
            .nth(1)
            .and_then(|rest| rest.split("])").next())
            .unwrap_or("")
            .to_string();

        assert!(handlers.contains("core_call,"), "lib.rs core_call");

        for name in [
            "setup_survey",
            "setup_recommend",
            "setup_apply",
            "setup_try",
            "stop_setup",
            "read_responsibilities",
            "read_run_records",
            "read_sensor_inputs",
            "read_scan_cache",
            "read_doctor",
            "run_setup_check",
            "apply_setup",
            "list_views",
            "write_view",
            "rename_view",
            "remove_view",
        ] {
            let hyphenated = name.replace('_', "-");

            assert!(!build.contains(name), "build.rs {name}");
            assert!(!app.contains(&hyphenated), "app.toml {name}");
            assert!(!handlers.contains(&format!("{name},")), "lib.rs {name}");
            assert!(
                !std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join(format!("permissions/autogenerated/{name}.toml"))
                    .exists(),
                "permission file {name}"
            );
        }

        for kept in [
            "read_scan_ticks",
            "write_scan_ticks",
            "read_settings",
            "write_settings",
            "read_describing",
            "read_config_keys",
            "read_recent_views",
        ] {
            assert!(build.contains(&format!("\"{kept}\"")), "build.rs {kept}");
            assert!(handlers.contains(&format!("{kept},")), "lib.rs {kept}");
        }
    }

    #[test]
    fn a_watch_continues_while_its_generation_is_the_stored_one() {
        assert!(git_watch_continues(1, Some(1)));
    }

    #[test]
    fn a_watch_stops_when_a_newer_generation_replaced_it() {
        assert!(!git_watch_continues(1, Some(2)));
    }

    #[test]
    fn a_watch_stops_once_unwatch_removed_its_generation() {
        assert!(!git_watch_continues(1, None));
    }

    #[test]
    fn a_window_with_no_folder_is_titled_with_the_app_name() {
        assert_eq!(title_for(None), APP_TITLE);
    }

    #[test]
    fn a_claimed_window_is_titled_with_its_own_folder() {
        let dir = TempDir::new().unwrap();
        let state = WindowState::default();

        state.claim("w-1", dir.path());

        let folder = state.folder_of("w-1").unwrap();

        assert_eq!(title_for(Some(folder.clone())), folder_title(&folder));
        assert_ne!(title_for(Some(folder)), APP_TITLE);
    }

    #[test]
    fn a_second_claim_leaves_the_first_windows_title_unchanged() {
        let first = TempDir::new().unwrap();
        let second = TempDir::new().unwrap();
        let state = WindowState::default();

        state.claim("w-1", first.path());

        let before = title_for(state.folder_of("w-1"));

        state.claim("w-2", second.path());

        assert_eq!(title_for(state.folder_of("w-1")), before);
        assert_eq!(
            title_for(state.folder_of("w-2")),
            folder_title(&state.folder_of("w-2").unwrap())
        );
        assert_ne!(before, title_for(state.folder_of("w-2")));
    }

    #[test]
    fn a_service_problem_is_an_error_and_a_null_problem_returns_the_settings() {
        let refused = serde_json::json!({"ok": {"problem": "x", "settings": null}});
        let accepted = serde_json::json!({"ok": {"problem": null, "settings": {"editor": "code"}}});
        let failed = serde_json::json!({"error": "boom"});

        assert_eq!(service_problem(&refused), Err("x".to_string()));
        assert_eq!(service_settings(&refused), Err("x".to_string()));
        assert_eq!(
            service_settings(&accepted),
            Ok(serde_json::json!({"editor": "code"}))
        );
        assert_eq!(service_settings(&failed), Err("boom".to_string()));
    }
}
