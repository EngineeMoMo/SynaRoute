use super::{
    files::{run, Action},
    merge,
    profiles::{Agent, Format},
};
use serde_json::{json, Value};
use std::fs;

const MODEL: &str = "org/route.v1:latest";
const CLIENTS: [Agent; 9] = Agent::ALL;

fn profile(agent: Agent, port: u16) -> Value {
    agent
        .build(port, vec![MODEL.into(), "alias".into()], |id| {
            (id == MODEL).then_some(64000)
        })
        .unwrap()
}

fn parse(agent: Agent, text: &str) -> Value {
    match agent.format() {
        Format::Json => jsonc_parser::parse_to_serde_value(text, &Default::default()).unwrap(),
        Format::Yaml => serde_yaml_ng::from_str(text).unwrap(),
        Format::Toml => toml::from_str(text).unwrap(),
    }
}

#[test]
fn each_client_uses_its_native_model_endpoint_and_auth_fields() {
    let (base, key) = ("http://127.0.0.1:12345/v1", "synaroute-local");
    for agent in CLIENTS {
        let doc = profile(agent, 12345);
        assert_eq!(
            parse(agent, &merge::render(agent, &doc).unwrap()),
            doc,
            "{agent:?}"
        );
        let (url, auth, model) = match agent {
            Agent::Grok => {
                let default = format!("synaroute/{MODEL}");
                assert_eq!(doc["models"]["default"], default);
                let entry = &doc["model"][default];
                assert_eq!(entry["api_backend"], "responses");
                assert_eq!(entry["context_window"], 64000);
                assert_eq!(doc["model"]["synaroute/alias"]["context_window"], 8192);
                (&entry["base_url"], &entry["api_key"], &entry["model"])
            }
            Agent::Hermes => {
                let entry = &doc["custom_providers"][0];
                assert_eq!(entry["name"], "synaroute");
                assert_eq!(entry["api_mode"], "chat_completions");
                assert!(entry["models"][MODEL].is_object());
                (&entry["base_url"], &entry["api_key"], &entry["model"])
            }
            Agent::Pi | Agent::Openclaw | Agent::Omp => {
                let root = if agent == Agent::Openclaw {
                    &doc["models"]
                } else {
                    &doc
                };
                let entry = &root["providers"]["synaroute"];
                assert_eq!(entry["api"], "openai-completions");
                (
                    &entry["baseUrl"],
                    &entry["apiKey"],
                    &entry["models"][0]["id"],
                )
            }
            Agent::Mcode | Agent::Opencode | Agent::OpencodeV1 => {
                let (table, options) = match agent {
                    Agent::Mcode => ("custom_provider", "options"),
                    Agent::Opencode => ("providers", "settings"),
                    _ => ("provider", "options"),
                };
                let entry = &doc[table]["synaroute"];
                if agent == Agent::Mcode {
                    assert_eq!(entry["api"], "openai-completions");
                    assert_eq!(entry["enabled"], true);
                }
                if agent == Agent::OpencodeV1 {
                    assert_eq!(entry["npm"], "@ai-sdk/openai-compatible");
                }
                if agent == Agent::Opencode {
                    assert_eq!(entry["package"], "@opencode/ai/providers/openai-compatible");
                }
                (
                    &entry[options]["baseURL"],
                    &entry[options]["apiKey"],
                    &entry["models"][MODEL]["name"],
                )
            }
            Agent::Kimi => {
                let entry = &doc["providers"]["synaroute"];
                let model = &doc["models"][format!("synaroute/{MODEL}")];
                assert_eq!(model["provider"], "synaroute");
                assert_eq!(model["max_context_size"], 64000);
                (&entry["base_url"], &entry["api_key"], &model["model"])
            }
        };
        assert_eq!(
            (url.as_str(), auth.as_str(), model.as_str()),
            (Some(base), Some(key), Some(MODEL)),
            "{agent:?}"
        );
    }
}

fn existing(agent: Agent) -> &'static str {
    match agent {
        Agent::Grok => "# keep my settings\n[models]\ndefault = 'mine'\n[model.mine]\napi_key = 'private-original'\n",
        Agent::Kimi => "# keep my settings\ndefault_model = 'mine'\n[providers.mine]\napi_key = 'private-original'\n",
        Agent::Hermes => "# keep my settings\nmodel: mine\ncustom_providers:\n  - name: mine\n    api_key: private-original\n",
        Agent::Mcode => "# keep my settings\ndefaultModel: mine\ncustom_provider:\n  mine:\n    name: private-original\n",
        Agent::Omp => "# keep my settings\nproviders:\n  mine:\n    apiKey: private-original\n",
        Agent::Openclaw => "{ // keep my settings\n models: {providers: {mine: {apiKey: 'private-original'}}},\n}",
        Agent::OpencodeV1 => "{ // keep my settings\n \"provider\": {\"mine\": {\"key\": \"private-original\"}},\n}",
        _ => "{ // keep my settings\n \"providers\": {\"mine\": {\"key\": \"private-original\"}},\n}",
    }
}

#[test]
fn apply_update_and_offline_restore_all_native_formats_without_exposing_existing_credentials() {
    for agent in CLIENTS {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("client-config");
        let original = existing(agent);
        fs::write(&path, original).unwrap();
        let check_as = if agent == Agent::OpencodeV1 { Agent::Opencode } else { agent };
        let current = |port| super::files::managed_current(&path, check_as, |owner| Ok(profile(owner, port))).unwrap();
        assert_eq!(current(12345), None);
        for port in [12345, 23456] {
            let document = profile(agent, port);
            let preview = run(
                agent,
                &path,
                Ok(Some(document.clone())),
                Action::Preview,
                None,
            )
            .unwrap();
            assert!(!serde_json::to_string(&preview)
                .unwrap()
                .contains("private-original"));
            assert!(preview.can_apply, "{agent:?}: {:?}", preview.issue);
            let done = run(
                agent,
                &path,
                Ok(Some(document)),
                Action::Apply,
                Some(&preview.revision),
            )
            .unwrap();
            assert_eq!(current(port), Some(true), "{agent:?}");
            assert_eq!(current(port + 1), Some(false), "{agent:?}");
            assert!(
                done.current && !done.can_apply && done.can_restore,
                "{agent:?}"
            );
            let live = fs::read_to_string(&path).unwrap();
            if agent == Agent::Kimi {
                assert_eq!(parse(agent, &live)["default_model"], "mine");
            }
            assert!(
                live.contains("keep my settings")
                    && live.contains("private-original")
                    && live.contains(&format!(":{port}/v1")),
                "{agent:?}"
            );
        }
        let offline = run(agent, &path, Ok(None), Action::Preview, None).unwrap();
        assert!(offline.can_restore && !offline.can_apply && offline.config.is_none());
        run(
            agent,
            &path,
            Ok(None),
            Action::Restore,
            Some(&offline.revision),
        )
        .unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), original, "{agent:?}");
        assert_eq!(temp.path().read_dir().unwrap().count(), 1);
    }
}

#[test]
fn stale_previews_and_external_changes_never_authorize_a_write() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("models.json");
    let config = || Ok(Some(profile(Agent::Pi, 12345)));
    let view = run(Agent::Pi, &path, config(), Action::Preview, None).unwrap();
    assert_eq!(temp.path().read_dir().unwrap().count(), 0);
    assert!(run(
        Agent::Pi,
        &path,
        Ok(Some(profile(Agent::Pi, 10001))),
        Action::Apply,
        Some(&view.revision)
    )
    .is_err());
    fs::write(&path, "{}").unwrap();
    assert!(run(
        Agent::Pi,
        &path,
        config(),
        Action::Apply,
        Some(&view.revision)
    )
    .is_err());
    let view = run(Agent::Pi, &path, config(), Action::Preview, None).unwrap();
    let applied = run(
        Agent::Pi,
        &path,
        config(),
        Action::Apply,
        Some(&view.revision),
    )
    .unwrap();
    fs::write(&path, "{\"user_edit\":true}").unwrap();
    assert!(run(
        Agent::Pi,
        &path,
        config(),
        Action::Restore,
        Some(&applied.revision)
    )
    .is_err());
    let refreshed = run(Agent::Pi, &path, config(), Action::Preview, None).unwrap();
    assert!(refreshed.can_restore && refreshed.can_apply && refreshed.config.is_some());
    run(
        Agent::Pi,
        &path,
        config(),
        Action::Restore,
        Some(&refreshed.revision),
    )
    .unwrap();
    let restored = fs::read_to_string(&path).unwrap();
    assert!(restored.contains("user_edit") && !restored.contains("synaroute"));
}

#[test]
fn preview_reports_grok_default_change_and_restore_preserves_later_user_provider() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("config.toml");
    fs::write(&path, existing(Agent::Grok)).unwrap();
    let config = || Ok(Some(profile(Agent::Grok, 12345)));
    let preview = run(Agent::Grok, &path, config(), Action::Preview, None).unwrap();
    assert!(preview.changes.iter().any(|change| change.path == "models.default"));
    let applied = run(
        Agent::Grok,
        &path,
        config(),
        Action::Apply,
        Some(&preview.revision),
    )
    .unwrap();
    let mut live: toml::Value = toml::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
    let models = live.as_table_mut().unwrap().get_mut("model").unwrap().as_table_mut().unwrap();
    models.insert(
        "later".into(),
        toml::toml! { api_key = "later-secret" }.into(),
    );
    live.as_table_mut().unwrap().get_mut("models").unwrap().as_table_mut().unwrap()
        .insert("default".into(), toml::Value::String("later".into()));
    fs::write(&path, toml::to_string(&live).unwrap()).unwrap();

    let refreshed = run(Agent::Grok, &path, config(), Action::Preview, None).unwrap();
    assert!(refreshed.can_restore);
    run(
        Agent::Grok,
        &path,
        config(),
        Action::Restore,
        Some(&refreshed.revision),
    )
    .unwrap();
    let restored: toml::Value = toml::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
    assert_eq!(restored["models"]["default"], toml::Value::String("later".into()));
    assert!(restored["model"].get("later").is_some());
    assert!(restored["model"].get("synaroute/org/route.v1:latest").is_none());
    assert!(applied.current);
}

#[test]
fn restoring_new_files_removes_only_what_was_created() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("config.yaml");
    let config = || Ok(Some(profile(Agent::Hermes, 12345)));
    let preview = run(Agent::Hermes, &path, config(), Action::Preview, None).unwrap();
    let applied = run(
        Agent::Hermes,
        &path,
        config(),
        Action::Apply,
        Some(&preview.revision),
    )
    .unwrap();
    run(
        Agent::Hermes,
        &path,
        config(),
        Action::Restore,
        Some(&applied.revision),
    )
    .unwrap();
    assert_eq!(temp.path().read_dir().unwrap().count(), 0);
}

#[test]
fn minimax_respects_the_clients_directory_lock() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("config.yaml");
    let config = || Ok(Some(profile(Agent::Mcode, 12345)));
    let view = run(Agent::Mcode, &path, config(), Action::Preview, None).unwrap();
    let lock = temp.path().join("config.yaml.lock");
    fs::create_dir(&lock).unwrap();
    assert!(run(
        Agent::Mcode,
        &path,
        config(),
        Action::Apply,
        Some(&view.revision)
    )
    .is_err());
    assert!(lock.is_dir() && !path.exists());
    fs::remove_dir(lock).unwrap();
    assert!(
        run(
            Agent::Mcode,
            &path,
            config(),
            Action::Apply,
            Some(&view.revision)
        )
        .unwrap()
        .current
    );
}

#[test]
fn common_starting_configs_keep_bom_line_endings_and_existing_defaults() {
    for (agent, text) in [
        (Agent::Grok, "# existing\n[models]\ndefault = 'mine'\n"),
        (Agent::Pi, "{\n  \"providers\": {}\n}\n"),
        (Agent::Hermes, "# existing\ncustom_providers: []\n"),
        (Agent::Mcode, "# existing\ncustom_provider: {}\n"),
        (Agent::Hermes, "# empty profile\n"),
    ] {
        let original = format!("\u{feff}{}", text.replace('\n', "\r\n"));
        let next = merge::merged(agent, Some(&original), &profile(agent, 12345)).unwrap();
        assert!(
            next.starts_with('\u{feff}') && !next.replace("\r\n", "").contains('\n'),
            "{agent:?}"
        );
        if agent == Agent::Pi {
            assert!(serde_json::from_str::<Value>(next.trim_start_matches('\u{feff}')).is_ok());
        }
    }
    let result = merge::merged(
        Agent::Kimi,
        Some("# existing\n"),
        &profile(Agent::Kimi, 12345),
    )
    .unwrap();
    assert_eq!(
        parse(Agent::Kimi, &result)["default_model"],
        format!("synaroute/{MODEL}")
    );
}

#[tokio::test]
async fn two_clients_route_to_their_own_secrets_models_logs_and_listeners() {
    use crate::{
        model::{CategoryType, ModelInfo, Protocol},
        proxy::ProxyManager,
        store::Store,
    };
    use http_body_util::{BodyExt, Full};
    use hyper::{body::Incoming, service::service_fn, Request, Response};
    use std::{convert::Infallible, sync::Arc, time::Duration};

    let temp = tempfile::tempdir().unwrap();
    let store = Arc::new(Store::credential_fixture(temp.path().join("config.json"), temp.path().join("secrets.enc")).unwrap());
    let mut settings = store.get_settings();
    settings.log_dir = Some(temp.path().join("logs").to_string_lossy().into_owned());
    store.save_settings(crate::model::UserPrefs::from(&settings)).unwrap();
    let proxy = Arc::new(ProxyManager::new(store.clone()));
    let mcp = Arc::new(crate::mcp::McpManager::new(store.clone()));
    store.set_proxy_port(CategoryType::Codex, 0).unwrap();
    let codex_port = proxy.start(CategoryType::Codex).await.unwrap();
    let mut clients = Vec::new();
    for (agent, protocol, suffix, model, secret) in [
        (Agent::Grok, Protocol::OpenaiResponses, "responses", "grok-only", "fixture-grok-upstream"),
        (Agent::Pi, Protocol::OpenaiChat, "chat/completions", "pi-only", "fixture-pi-upstream"),
    ] {
        let category = agent.category();
        store.set_proxy_port(category, 0).unwrap();
        assert!(crate::service::apply_tool_config(&store, &proxy, category).await.is_err());
        assert_eq!(proxy.port_of(category), None);
        let upstream = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let mut key = crate::service::tests::key(category);
        key.id = format!("{}-key", category.as_str());
        key.tier_opus = Some("foreign-tier-model".into());
        key.base_url = format!("http://{}", upstream.local_addr().unwrap());
        key.protocol = protocol;
        key.models.push(ModelInfo {
            real_name: model.into(),
            source: "manual".into(),
            fetched_at: None,
            context_window: None,
            max_output_tokens: None,
        });
        store
            .secrets
            .write()
            .set(&key.id, secret)
            .unwrap();
        store.upsert_key(key).unwrap();
        let server = tokio::spawn(async move {
            let (socket, _) = upstream.accept().await.unwrap();
            let service = service_fn(move |request: Request<Incoming>| async move {
                assert_eq!(request.uri().path(), format!("/v1/{suffix}"));
                assert_eq!(
                    request.headers()["authorization"],
                    format!("Bearer {secret}")
                );
                let body = request.collect().await.unwrap().to_bytes();
                assert_eq!(
                    serde_json::from_slice::<Value>(&body).unwrap()["model"],
                    model
                );
                let answer = if agent == Agent::Grok {
                    json!({"id":"response-fixture","object":"response","status":"completed","output":[]})
                } else {
                    json!({"id":"chat-fixture","object":"chat.completion","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}]})
                };
                Ok::<_, Infallible>(
                    Response::builder()
                        .header("Content-Type", "application/json")
                        .header("Connection", "close")
                        .body(Full::new(bytes::Bytes::from(answer.to_string())))
                        .unwrap(),
                )
            });
            hyper::server::conn::http1::Builder::new()
                .serve_connection(hyper_util::rt::TokioIo::new(socket), service)
                .await
                .unwrap();
        });
        crate::service::apply_tool_config(&store, &proxy, category).await.unwrap();
        clients.push((agent, suffix, model, server));
    }
    let grok_port = proxy.port_of(CategoryType::Grok).unwrap();
    let pi_port = proxy.port_of(CategoryType::Pi).unwrap();
    assert_eq!(std::collections::HashSet::from([codex_port, grok_port, pi_port]).len(), 3);
    for (agent, suffix, model, server) in clients {
        let category = agent.category();
        let port = proxy.port_of(category).unwrap();
        let profile = agent.document(&store, port).unwrap();
        assert!(!profile.to_string().contains("fixture-"));
        assert!(!profile.to_string().contains("claude-opus-4-5"));
        assert!(!profile.to_string().contains(if agent == Agent::Grok { "pi-only" } else { "grok-only" }));
        assert!(profile.to_string().contains(model));
        let (base, auth, body) = if agent == Agent::Grok {
            let entry = &profile["model"][profile["models"]["default"].as_str().unwrap()];
            (
                &entry["base_url"],
                &entry["api_key"],
                json!({"model":entry["model"],"input":"hi","stream":false}),
            )
        } else {
            let entry = &profile["providers"]["synaroute"];
            (
                &entry["baseUrl"],
                &entry["apiKey"],
                json!({"model":entry["models"][0]["id"],"messages":[{"role":"user","content":"hi"}]}),
            )
        };
        let client = reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(10))
            .build()
            .unwrap();
        let reply = client
            .post(format!("{}/{suffix}", base.as_str().unwrap()))
            .bearer_auth(auth.as_str().unwrap())
            .json(&body)
            .send()
            .await
            .unwrap();
        let status = reply.status();
        let body = reply.text().await.unwrap();
        assert!(status.is_success(), "{agent:?}: {status}, {body}");
        assert!(body.contains("fixture"));
        tokio::time::timeout(Duration::from_secs(5), server)
            .await
            .unwrap()
            .unwrap();
        assert!(store.list_events(category).iter().any(|event| event.kind == "route" && event.key_id.as_deref() == Some(&format!("{}-key", category.as_str()))));
        crate::service::switch_to_official(&store, &proxy, &mcp, category).await.unwrap();
        assert_eq!(proxy.port_of(category), None);
        assert_eq!(proxy.port_of(CategoryType::Codex), Some(codex_port));
        if agent == Agent::Grok { assert_eq!(proxy.port_of(CategoryType::Pi), Some(pi_port)); }
    }
    assert!(store.list_events(CategoryType::Codex).iter().all(|event| event.kind != "route"));
    proxy.stop(CategoryType::Codex);
}

#[test]
fn formats_belong_to_every_explicit_client_and_only_opencode_has_two() {
    use crate::model::CategoryType;
    for category in CategoryType::ALL {
        let count = CLIENTS.iter().filter(|agent| agent.category() == category).count();
        assert_eq!(count, if category == CategoryType::OpenCode { 2 } else { usize::from(category.explicit_config()) });
    }
    let old: crate::model::AppSettings = serde_json::from_value(json!({"theme":"system","proxyPorts":{"claude-cli":48000,"codex":48001,"claude-desktop":48002},"activeModels":{"codex":"old-model"}})).unwrap();
    assert_eq!(old.proxy_ports.len(), 3);
    assert_eq!(old.active_models.get(&CategoryType::Codex).map(String::as_str), Some("old-model"));
    assert!(!old.active_models.contains_key(&CategoryType::OpenCode));
    assert!(!old.proxy_ports.contains_key(&CategoryType::Grok));
}

#[test]
fn a_new_client_respects_existing_ports_even_if_its_default_was_already_in_use() {
    use crate::model::CategoryType::{Codex, Grok, Pi};
    let grok_default = Grok.meta().default_port;
    let configured = std::collections::BTreeMap::from([(Codex, grok_default)]);
    assert!(Grok.other_ports(&configured).contains(&grok_default));
    assert!(!Codex.other_ports(&configured).contains(&grok_default));
    assert!(Grok.other_ports(&configured).contains(&Pi.meta().default_port));
}

#[test]
fn malformed_files_or_foreign_entries_are_never_replaced() {
    for (agent, source) in [
        (Agent::Pi, "{\"providers\":17}"),
        (Agent::Opencode, "{\"provider\":{\"synaroute\":{}}}"),
        (Agent::Grok, "[model.'synaroute/alias']\nmodel = 'mine'"),
        (
            Agent::Hermes,
            "custom_providers:\n- name: synaroute\n  api_key: mine",
        ),
        (Agent::Hermes, "providers: {synaroute: {api_key: mine}}"),
        (Agent::Mcode, "custom_provider: ["),
        (Agent::Openclaw, "{models: {$include: 'private.json5'}}"),
        (Agent::Pi, "{\"providers\": {}, \"providers\": {}}"),
    ] {
        assert!(
            merge::merged(agent, Some(source), &profile(agent, 1)).is_err(),
            "{agent:?}: {source}"
        );
    }
    assert!(Agent::Grok.build(1, vec![], |_| None).is_err());
    assert!(Agent::Mcode
        .build(1, vec!["{env:TOKEN}".into()], |_| None)
        .is_err());
    assert_eq!(
        parse(
            Agent::Pi,
            &merge::merged(Agent::Pi, None, &profile(Agent::Pi, 1)).unwrap()
        )["providers"]["synaroute"]["models"][1],
        json!({"id":"alias", "name":"alias"})
    );
}
