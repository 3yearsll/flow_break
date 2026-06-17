#![allow(unexpected_cfgs)]

use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};

use base64::{engine::general_purpose, Engine as _};
use serde::{Deserialize, Serialize};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WebviewWindow,
};

#[derive(Default)]
struct AppState {
    tray: Mutex<Option<TrayIcon>>,
    lock_active: Mutex<bool>,
    allow_exit: Mutex<bool>,
    keyboard_blocker: Mutex<Option<macos::KeyboardBlocker>>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct FlowBreakSettings {
    work_duration_minutes: u16,
    break_duration_minutes: u16,
    reminder_lead_minutes: u16,
    reward_mode: String,
    photo_directory: Option<String>,
    sound_enabled: bool,
    #[serde(default = "default_ui_theme")]
    ui_theme: String,
    #[serde(default = "default_ambient_backdrop_enabled")]
    ambient_backdrop_enabled: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PhotoAsset {
    path: String,
    file_name: String,
}

#[derive(Clone, Debug, Serialize)]
struct TrayCommandPayload {
    command: &'static str,
}

#[derive(Clone, Debug, Serialize)]
struct MainSectionPayload {
    section: &'static str,
}

const MAX_PHOTO_DATA_URL_BYTES: u64 = 25 * 1024 * 1024;
const MAX_PHOTO_SCAN_DEPTH: usize = 8;
const MAX_PHOTO_SCAN_ENTRIES: usize = 20_000;
const MAX_PHOTO_SCAN_RESULTS: usize = 2_000;
const CLEAR_FOCUS_STATE_SCRIPT: &str = r##"
(() => {
    const runtimeKey = "flowbreak.timerRuntime";
    const breakSessionKey = "flowbreak.breakSession";
    const rawRuntime = window.localStorage.getItem(runtimeKey);

    if (!rawRuntime) {
        return;
    }

    try {
        const runtime = JSON.parse(rawRuntime);
        if (!["focusing", "paused", "pre-lock"].includes(runtime?.status)) {
            return;
        }

        window.localStorage.setItem(runtimeKey, JSON.stringify({
            status: "idle",
            focusEndsAt: null,
            pausedRemainingMs: null,
            breakSession: null,
            preLockNotified: false
        }));
        window.localStorage.removeItem(breakSessionKey);
    } catch {
        window.localStorage.removeItem(runtimeKey);
        window.localStorage.removeItem(breakSessionKey);
    }

    window.dispatchEvent(new CustomEvent("flowbreak:focus-state-cleared"));
})();
"##;

fn default_ui_theme() -> String {
    "system".into()
}

fn default_ambient_backdrop_enabled() -> bool {
    true
}

#[tauri::command]
fn load_settings(app: AppHandle) -> Result<Option<FlowBreakSettings>, String> {
    let path = settings_path(&app)?;

    if !path.exists() {
        return Ok(None);
    }

    let raw = fs::read_to_string(path).map_err(|error| error.to_string())?;
    let settings = serde_json::from_str(&raw).map_err(|error| error.to_string())?;
    Ok(Some(settings))
}

#[tauri::command]
fn save_settings(app: AppHandle, settings: FlowBreakSettings) -> Result<(), String> {
    let path = settings_path(&app)?;

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }

    let raw = serde_json::to_string_pretty(&settings).map_err(|error| error.to_string())?;
    fs::write(path, raw).map_err(|error| error.to_string())
}

#[tauri::command]
fn set_tray_title(state: State<'_, AppState>, title: String) -> Result<(), String> {
    if let Some(tray) = state
        .tray
        .lock()
        .map_err(|error| error.to_string())?
        .as_ref()
    {
        tray.set_title(Some(&title))
            .map_err(|error| error.to_string())?;
    }

    Ok(())
}

#[tauri::command]
fn show_panel_window(app: AppHandle) -> Result<(), String> {
    open_main_section(app, "dashboard")
}

#[tauri::command]
fn open_settings_window(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("settings") {
        macos::activate_app();
        show_window(&window)?;
    }

    Ok(())
}

#[tauri::command]
fn show_lock_window(app: AppHandle) -> Result<(), String> {
    set_lock_active(&app, true)?;

    if let Some(window) = app.get_webview_window("lock") {
        macos::activate_app();
        macos::enter_presentation()?;
        ensure_lock_route(&window);
        macos::configure_lock_window(&window)?;
        window
            .set_always_on_top(true)
            .map_err(|error| error.to_string())?;
        window
            .set_fullscreen(false)
            .map_err(|error| error.to_string())?;
        show_window(&window)?;
        ensure_lock_route(&window);
        macos::configure_lock_window(&window)?;
        macos::enter_presentation()?;
    }

    if let Err(error) = start_keyboard_blocker(&app) {
        eprintln!("Failed to disable keyboard during break: {error}");
    }

    Ok(())
}

#[tauri::command]
fn close_lock_window(app: AppHandle) -> Result<(), String> {
    set_lock_active(&app, false)?;
    stop_keyboard_blocker(&app)?;

    if let Some(window) = app.get_webview_window("lock") {
        window.hide().map_err(|error| error.to_string())?;
        window
            .set_always_on_top(false)
            .map_err(|error| error.to_string())?;
        macos::restore_lock_window(&window)?;
    }

    macos::exit_presentation()?;
    Ok(())
}

#[tauri::command]
fn quit_app(app: AppHandle) -> Result<(), String> {
    if is_lock_active(&app) {
        return Err("Cannot quit during an active break".into());
    }

    request_app_exit(app)
}

#[tauri::command]
fn enter_lock_presentation() -> Result<(), String> {
    macos::enter_presentation()
}

#[tauri::command]
fn exit_lock_presentation() -> Result<(), String> {
    macos::exit_presentation()
}

#[tauri::command]
fn scan_photo_directory(directory: String) -> Result<Vec<PhotoAsset>, String> {
    let root = fs::canonicalize(PathBuf::from(directory)).map_err(|error| error.to_string())?;

    if !root.is_dir() {
        return Ok(Vec::new());
    }

    let mut photos = Vec::new();
    let mut visited = HashSet::new();
    let mut entries_seen = 0;
    scan_directory(&root, &mut photos, &mut visited, 0, &mut entries_seen)?;
    photos.sort_by(|a, b| a.file_name.cmp(&b.file_name));
    Ok(photos)
}

#[tauri::command]
fn load_photo_data_url(path: String) -> Result<String, String> {
    let path = PathBuf::from(path);

    if !path.is_file() || !is_supported_image(&path) {
        return Err("Unsupported image path".into());
    }

    let metadata = fs::metadata(&path).map_err(|error| error.to_string())?;
    if metadata.len() > MAX_PHOTO_DATA_URL_BYTES {
        return Err("Image is too large to preview".into());
    }

    let bytes = fs::read(&path).map_err(|error| error.to_string())?;
    let mime = image_mime_type(&path).ok_or_else(|| "Unsupported image type".to_string())?;
    let encoded = general_purpose::STANDARD.encode(bytes);

    Ok(format!("data:{mime};base64,{encoded}"))
}

pub fn run() {
    let app = tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .setup(|app| {
            macos::set_regular_activation_policy();
            macos::exit_presentation().ok();
            create_tray(app)?;
            let _ = open_settings_window(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::CloseRequested { api, .. } => {
                if window.label() == "lock" || is_lock_active(window.app_handle()) {
                    api.prevent_close();
                    let _ = show_lock_window(window.app_handle().clone());
                } else if matches!(window.label(), "main" | "settings") {
                    api.prevent_close();
                    clear_focus_state(window.app_handle());
                    let _ = window.hide();
                }
            }
            tauri::WindowEvent::Destroyed => {
                if window.label() == "lock" {
                    let _ = set_lock_active(window.app_handle(), false);
                    let _ = stop_keyboard_blocker(window.app_handle());
                }
                macos::exit_presentation().ok();
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            load_settings,
            save_settings,
            set_tray_title,
            show_panel_window,
            open_settings_window,
            show_lock_window,
            close_lock_window,
            quit_app,
            enter_lock_presentation,
            exit_lock_presentation,
            scan_photo_directory,
            load_photo_data_url
        ])
        .build(tauri::generate_context!())
        .expect("error while building FlowBreak");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::ExitRequested { api, .. } = event {
            if is_lock_active(app_handle) {
                api.prevent_exit();
                let _ = show_lock_window(app_handle.clone());
            } else if !is_exit_allowed(app_handle) {
                api.prevent_exit();
                let _ = request_app_exit(app_handle.clone());
            }
        }
    });
}

fn create_tray(app: &mut tauri::App) -> tauri::Result<()> {
    let open_main = MenuItem::with_id(app, "open-main-panel", "打开主面板", true, None::<&str>)?;
    let start = MenuItem::with_id(app, "start", "开始专注", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "open-settings", "设置", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open_main, &start, &settings])?;

    let mut tray_builder = TrayIconBuilder::new()
        .title("FlowBreak")
        .tooltip("FlowBreak")
        .menu(&menu)
        .show_menu_on_left_click(false);

    if let Some(icon) = app.app_handle().default_window_icon().cloned() {
        tray_builder = tray_builder.icon(icon).icon_as_template(true);
    }

    let tray = tray_builder
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open-main-panel" => {
                let _ = open_main_section(app.clone(), "dashboard");
            }
            "start" => {
                let _ = app.emit(
                    "flowbreak:tray-command",
                    TrayCommandPayload { command: "start" },
                );
            }
            "open-settings" => {
                let _ = open_main_section(app.clone(), "settings");
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                let _ = open_main_section(app.clone(), "dashboard");
            }
        })
        .build(app)?;

    let state = app.state::<AppState>();
    *state.tray.lock().expect("tray mutex poisoned") = Some(tray);

    Ok(())
}

fn open_main_section(app: AppHandle, section: &'static str) -> Result<(), String> {
    open_settings_window(app.clone())?;
    app.emit("flowbreak:main-section", MainSectionPayload { section })
        .map_err(|error| error.to_string())
}

fn show_window(window: &WebviewWindow) -> Result<(), String> {
    window.unminimize().map_err(|error| error.to_string())?;
    window.show().map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())
}

fn ensure_lock_route(window: &WebviewWindow) {
    let _ = window.eval(
        r##"
        if (window.location.hash !== "#/lock") {
            window.location.hash = "#/lock";
        }
        "##,
    );
}

fn clear_focus_state(app: &AppHandle) {
    let _ = app.emit("flowbreak:clear-focus-state", ());

    for window in app.webview_windows().values() {
        let _ = window.eval(CLEAR_FOCUS_STATE_SCRIPT);
    }
}

fn set_lock_active(app: &AppHandle, active: bool) -> Result<(), String> {
    let state = app.state::<AppState>();
    *state
        .lock_active
        .lock()
        .map_err(|error| error.to_string())? = active;
    Ok(())
}

fn is_lock_active(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    state
        .lock_active
        .lock()
        .map(|active| *active)
        .unwrap_or(false)
}

fn set_allow_exit(app: &AppHandle, allow: bool) -> Result<(), String> {
    let state = app.state::<AppState>();
    *state.allow_exit.lock().map_err(|error| error.to_string())? = allow;
    Ok(())
}

fn is_exit_allowed(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    state
        .allow_exit
        .lock()
        .map(|allow_exit| *allow_exit)
        .unwrap_or(false)
}

fn request_app_exit(app: AppHandle) -> Result<(), String> {
    clear_focus_state(&app);
    let _ = stop_keyboard_blocker(&app);
    exit_lock_presentation()?;
    set_allow_exit(&app, true)?;
    app.exit(0);
    Ok(())
}

fn start_keyboard_blocker(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let mut blocker = state
        .keyboard_blocker
        .lock()
        .map_err(|error| error.to_string())?;

    if blocker.is_none() {
        *blocker = Some(macos::KeyboardBlocker::start()?);
    }

    Ok(())
}

fn stop_keyboard_blocker(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let mut blocker = state
        .keyboard_blocker
        .lock()
        .map_err(|error| error.to_string())?;

    if let Some(mut active_blocker) = blocker.take() {
        active_blocker.stop();
    }

    Ok(())
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    Ok(dir.join("settings.json"))
}

fn scan_directory(
    root: &Path,
    photos: &mut Vec<PhotoAsset>,
    visited: &mut HashSet<PathBuf>,
    depth: usize,
    entries_seen: &mut usize,
) -> Result<(), String> {
    if depth > MAX_PHOTO_SCAN_DEPTH
        || *entries_seen >= MAX_PHOTO_SCAN_ENTRIES
        || photos.len() >= MAX_PHOTO_SCAN_RESULTS
    {
        return Ok(());
    }

    let Ok(canonical_root) = fs::canonicalize(root) else {
        return Ok(());
    };
    if !visited.insert(canonical_root) {
        return Ok(());
    }

    let Ok(entries) = fs::read_dir(root) else {
        return Ok(());
    };

    for entry in entries {
        if *entries_seen >= MAX_PHOTO_SCAN_ENTRIES || photos.len() >= MAX_PHOTO_SCAN_RESULTS {
            break;
        }

        let Ok(entry) = entry else {
            continue;
        };
        let path = entry.path();
        let Ok(metadata) = fs::symlink_metadata(&path) else {
            continue;
        };
        let file_type = metadata.file_type();

        if file_type.is_symlink() {
            continue;
        }

        *entries_seen += 1;

        if file_type.is_dir() {
            scan_directory(&path, photos, visited, depth + 1, entries_seen)?;
            continue;
        }

        if !file_type.is_file() {
            continue;
        }

        if !is_supported_image(&path) {
            continue;
        }

        let Some(file_name) = path.file_name().and_then(|name| name.to_str()) else {
            continue;
        };

        photos.push(PhotoAsset {
            path: path.to_string_lossy().to_string(),
            file_name: file_name.to_string(),
        });
    }

    Ok(())
}

fn is_supported_image(path: &Path) -> bool {
    let Some(extension) = path.extension().and_then(|extension| extension.to_str()) else {
        return false;
    };

    matches!(
        extension.to_ascii_lowercase().as_str(),
        "jpg" | "jpeg" | "png" | "webp" | "gif" | "bmp" | "tif" | "tiff" | "heic" | "heif"
    )
}

fn image_mime_type(path: &Path) -> Option<&'static str> {
    let extension = path.extension()?.to_str()?.to_ascii_lowercase();

    match extension.as_str() {
        "jpg" | "jpeg" => Some("image/jpeg"),
        "png" => Some("image/png"),
        "webp" => Some("image/webp"),
        "gif" => Some("image/gif"),
        "bmp" => Some("image/bmp"),
        "tif" | "tiff" => Some("image/tiff"),
        "heic" => Some("image/heic"),
        "heif" => Some("image/heif"),
        _ => None,
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use std::{
        ptr,
        sync::{
            atomic::{AtomicBool, Ordering},
            mpsc, Arc,
        },
        thread::{self, JoinHandle},
        time::Duration,
    };

    use core_foundation::runloop::{kCFRunLoopCommonModes, kCFRunLoopDefaultMode, CFRunLoop};
    use core_graphics::event::{
        CGEventTap, CGEventTapLocation, CGEventTapOptions, CGEventTapPlacement, CGEventType,
        CallbackResult,
    };
    use objc::{class, msg_send, runtime::Object, sel, sel_impl};
    use tauri::WebviewWindow;

    const NS_APPLICATION_ACTIVATION_POLICY_REGULAR: isize = 0;
    const NS_NORMAL_WINDOW_LEVEL: isize = 0;
    const NS_SCREEN_SAVER_WINDOW_LEVEL: isize = 1000;

    const PRESENTATION_HIDE_DOCK: usize = 1 << 1;
    const PRESENTATION_DISABLE_APPLE_MENU: usize = 1 << 4;
    const PRESENTATION_DISABLE_PROCESS_SWITCHING: usize = 1 << 5;
    const PRESENTATION_DISABLE_FORCE_QUIT: usize = 1 << 6;
    const PRESENTATION_DISABLE_SESSION_TERMINATION: usize = 1 << 7;
    const PRESENTATION_DISABLE_HIDE_APPLICATION: usize = 1 << 8;
    const PRESENTATION_DISABLE_CURSOR_LOCATION_ASSISTANCE: usize = 1 << 12;

    const COLLECTION_CAN_JOIN_ALL_SPACES: usize = 1 << 0;
    const COLLECTION_STATIONARY: usize = 1 << 4;
    const COLLECTION_IGNORES_CYCLE: usize = 1 << 6;
    const COLLECTION_FULL_SCREEN_AUXILIARY: usize = 1 << 8;
    const COLLECTION_FULL_SCREEN_DISALLOWS_TILING: usize = 1 << 12;
    const COLLECTION_CAN_JOIN_ALL_APPLICATIONS: usize = 1 << 18;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct NSPoint {
        x: f64,
        y: f64,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct NSSize {
        width: f64,
        height: f64,
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct NSRect {
        origin: NSPoint,
        size: NSSize,
    }

    pub struct KeyboardBlocker {
        active: Arc<AtomicBool>,
        thread: Option<JoinHandle<()>>,
    }

    impl KeyboardBlocker {
        pub fn start() -> Result<Self, String> {
            let active = Arc::new(AtomicBool::new(true));
            let thread_active = Arc::clone(&active);
            let (status_sender, status_receiver) = mpsc::channel();

            let thread = thread::Builder::new()
                .name("flowbreak-keyboard-blocker".into())
                .spawn(move || {
                    if !has_keyboard_listen_access() && !request_keyboard_listen_access() {
                        let _ = status_sender.send(Err(
                            "keyboard event tap unavailable; grant Input Monitoring permission"
                                .to_string(),
                        ));
                        return;
                    }

                    let event_tap = CGEventTap::new(
                        CGEventTapLocation::HID,
                        CGEventTapPlacement::HeadInsertEventTap,
                        CGEventTapOptions::Default,
                        vec![
                            CGEventType::KeyDown,
                            CGEventType::KeyUp,
                            CGEventType::FlagsChanged,
                        ],
                        |_proxy, event_type, _event| match event_type {
                            CGEventType::KeyDown => CallbackResult::Drop,
                            CGEventType::KeyUp | CGEventType::FlagsChanged => {
                                CallbackResult::Keep
                            }
                            _ => CallbackResult::Keep,
                        },
                    );

                    let Ok(event_tap) = event_tap else {
                        let _ = status_sender.send(Err(
                            "keyboard event tap unavailable; grant Input Monitoring or Accessibility permission"
                                .to_string(),
                        ));
                        return;
                    };

                    let Ok(loop_source) = event_tap.mach_port().create_runloop_source(0) else {
                        let _ = status_sender
                            .send(Err("keyboard event tap run loop source failed".into()));
                        return;
                    };

                    let run_loop = CFRunLoop::get_current();
                    run_loop.add_source(&loop_source, unsafe { kCFRunLoopCommonModes });
                    event_tap.enable();
                    let _ = status_sender.send(Ok(()));

                    while thread_active.load(Ordering::SeqCst) {
                        CFRunLoop::run_in_mode(
                            unsafe { kCFRunLoopDefaultMode },
                            Duration::from_millis(100),
                            false,
                        );
                    }
                })
                .map_err(|error| error.to_string())?;

            match status_receiver.recv_timeout(Duration::from_secs(1)) {
                Ok(Ok(())) => Ok(Self {
                    active,
                    thread: Some(thread),
                }),
                Ok(Err(error)) => {
                    active.store(false, Ordering::SeqCst);
                    let _ = thread.join();
                    Err(error)
                }
                Err(error) => {
                    active.store(false, Ordering::SeqCst);
                    let _ = thread.join();
                    Err(format!("keyboard event tap did not start: {error}"))
                }
            }
        }

        pub fn stop(&mut self) {
            self.active.store(false, Ordering::SeqCst);
            if let Some(thread) = self.thread.take() {
                let _ = thread.join();
            }
        }
    }

    fn has_keyboard_listen_access() -> bool {
        unsafe { CGPreflightListenEventAccess() }
    }

    fn request_keyboard_listen_access() -> bool {
        unsafe { CGRequestListenEventAccess() }
    }

    impl Drop for KeyboardBlocker {
        fn drop(&mut self) {
            self.stop();
        }
    }

    pub fn set_regular_activation_policy() {
        unsafe {
            let app: *mut Object = msg_send![class!(NSApplication), sharedApplication];
            let _: bool = msg_send![
                app,
                setActivationPolicy: NS_APPLICATION_ACTIVATION_POLICY_REGULAR
            ];
        }
    }

    pub fn activate_app() {
        unsafe {
            let app: *mut Object = msg_send![class!(NSApplication), sharedApplication];
            let _: () = msg_send![app, activateIgnoringOtherApps: true];
        }
    }

    pub fn configure_lock_window(window: &WebviewWindow) -> Result<(), String> {
        let ns_window = ns_window(window)?;

        unsafe {
            let screen: *mut Object = msg_send![class!(NSScreen), mainScreen];
            if !screen.is_null() {
                let frame: NSRect = msg_send![screen, visibleFrame];
                let _: () = msg_send![ns_window, setFrame: frame display: true];
            }

            let behavior = COLLECTION_CAN_JOIN_ALL_SPACES
                | COLLECTION_STATIONARY
                | COLLECTION_IGNORES_CYCLE
                | COLLECTION_FULL_SCREEN_AUXILIARY
                | COLLECTION_FULL_SCREEN_DISALLOWS_TILING
                | COLLECTION_CAN_JOIN_ALL_APPLICATIONS;
            let _: () = msg_send![ns_window, setCollectionBehavior: behavior];
            let _: () = msg_send![ns_window, setLevel: NS_SCREEN_SAVER_WINDOW_LEVEL];
            let _: () = msg_send![ns_window, setHidesOnDeactivate: false];
            let _: () = msg_send![ns_window, setCanHide: false];
            let _: () = msg_send![ns_window, makeKeyAndOrderFront: ptr::null_mut::<Object>()];
            let _: () = msg_send![ns_window, orderFrontRegardless];
        }

        Ok(())
    }

    pub fn restore_lock_window(window: &WebviewWindow) -> Result<(), String> {
        let ns_window = ns_window(window)?;

        unsafe {
            let _: () = msg_send![ns_window, setCollectionBehavior: 0usize];
            let _: () = msg_send![ns_window, setLevel: NS_NORMAL_WINDOW_LEVEL];
            let _: () = msg_send![ns_window, setCanHide: true];
        }

        Ok(())
    }

    pub fn enter_presentation() -> Result<(), String> {
        unsafe {
            let app: *mut Object = msg_send![class!(NSApplication), sharedApplication];
            let _: () = msg_send![app, activateIgnoringOtherApps: true];
            let options = PRESENTATION_HIDE_DOCK
                | PRESENTATION_DISABLE_APPLE_MENU
                | PRESENTATION_DISABLE_PROCESS_SWITCHING
                | PRESENTATION_DISABLE_FORCE_QUIT
                | PRESENTATION_DISABLE_SESSION_TERMINATION
                | PRESENTATION_DISABLE_HIDE_APPLICATION
                | PRESENTATION_DISABLE_CURSOR_LOCATION_ASSISTANCE;
            let _: () = msg_send![app, setPresentationOptions: options];
        }

        Ok(())
    }

    pub fn exit_presentation() -> Result<(), String> {
        unsafe {
            let app: *mut Object = msg_send![class!(NSApplication), sharedApplication];
            let _: () = msg_send![app, setPresentationOptions: 0usize];
        }

        Ok(())
    }

    fn ns_window(window: &WebviewWindow) -> Result<*mut Object, String> {
        window
            .ns_window()
            .map(|window| window.cast::<Object>())
            .map_err(|error| error.to_string())
    }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGPreflightListenEventAccess() -> bool;
        fn CGRequestListenEventAccess() -> bool;
    }
}

#[cfg(not(target_os = "macos"))]
mod macos {
    use tauri::WebviewWindow;

    #[derive(Default)]
    pub struct KeyboardBlocker;

    impl KeyboardBlocker {
        pub fn start() -> Result<Self, String> {
            Ok(Self)
        }

        pub fn stop(&mut self) {}
    }

    pub fn set_regular_activation_policy() {}

    pub fn activate_app() {}

    pub fn configure_lock_window(_: &WebviewWindow) -> Result<(), String> {
        Ok(())
    }

    pub fn restore_lock_window(_: &WebviewWindow) -> Result<(), String> {
        Ok(())
    }

    pub fn enter_presentation() -> Result<(), String> {
        Ok(())
    }

    pub fn exit_presentation() -> Result<(), String> {
        Ok(())
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::{
        os::unix::fs::symlink,
        time::{SystemTime, UNIX_EPOCH},
    };

    #[test]
    fn scan_photo_directory_does_not_follow_directory_symlinks() {
        let root = unique_temp_dir("symlink-scan");
        let real = root.join("real");
        let linked = root.join("linked");

        fs::create_dir_all(&real).expect("create real photo directory");
        fs::write(real.join("photo.jpg"), b"fake image").expect("create fake photo");
        symlink(&real, &linked).expect("create directory symlink");

        let photos = scan_photo_directory(root.to_string_lossy().to_string()).expect("scan photos");

        fs::remove_dir_all(&root).ok();

        assert_eq!(photos.len(), 1);
        assert_eq!(photos[0].file_name, "photo.jpg");
    }

    fn unique_temp_dir(name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock before unix epoch")
            .as_nanos();
        let path =
            std::env::temp_dir().join(format!("flowbreak-{name}-{}-{nanos}", std::process::id()));

        fs::create_dir_all(&path).expect("create temp dir");
        path
    }
}
