use super::Probe;
use crate::{mcp::hub, model::{CategoryType, Protocol, ProviderKey, TokenUsage}, store::routing::{dispatch::Meter, history, insights, library, scenes, simulator}};
use std::{sync::{Arc, Mutex}, time::Duration};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

pub fn run() {
    let root = tempfile::tempdir().unwrap();
    let store = Arc::new(crate::Store::open_in(root.path().join("app")).unwrap());
    if cfg!(target_os = "linux") {
        store.secrets.write().enable_master_password(&uuid::Uuid::new_v4().to_string()).unwrap();
    }
    for (priority, id) in ["native", "alternate"].into_iter().enumerate() {
        let key = ProviderKey { id: id.into(), name: id.into(), priority: priority as i32, protocol: Protocol::Gemini,
            category_id: CategoryType::Codex, enabled: true, ..Default::default() };
        store.upsert_key(key).unwrap();
    }
    let project = root.path().join("project");
    std::fs::create_dir(&project).unwrap();
    let path = project.display().to_string();
    let catalog = library::Catalog { workspaces: vec![library::Workspace { path: path.clone(), scene: None, skills: vec![], budget_cents: 100 }], ..Default::default() };
    store.routing_runtime.library.save(catalog).unwrap();
    let meter = Meter { session: Some("local-session".into()), ..Default::default() };
    meter.settle(&store, CategoryType::Codex, "native", "fixture", Some(TokenUsage { input: 50, output: 10, ..Default::default() }));
    let state = crate::AppState { proxy: Arc::new(crate::ProxyManager::new(store.clone())), mcp: Arc::new(crate::McpManager::new(store.clone())), store };
    let profile = root.path().join("webview");
    let app = tauri::Builder::default().any_thread().manage(state).manage(Probe(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![super::probe_done, simulator::simulate_route, insights::routing_insights,
            hub::agent_service_stats, library::agent_library, scenes::activate_workspace, history::config_history])
        .setup(move |app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("workbench.html".into())).data_directory(profile).visible(false).build()?;
            let handle = app.handle().clone();
            std::thread::spawn(move || { std::thread::sleep(Duration::from_secs(60)); handle.exit(2); });
            Ok(())
        }).build(tauri::generate_context!("testdata/native-acceptance/tauri.conf.json")).unwrap();
    let handle = app.handle().clone();
    assert_eq!(app.run_return(|_, _| {}), 0, "workbench IPC timed out");
    let report = handle.state::<Probe>().0.lock().unwrap().take().expect("missing workbench report");
    println!("NATIVE_WORKBENCH={report}");
    assert!(report.get("error").is_none(), "{report}");
    for flag in ["simulate", "bills", "project", "history", "memory", "mcp"] { assert_eq!(report[flag], true, "{flag}: {report}"); }
    assert!(std::fs::read_dir(project).unwrap().next().is_none());
}
