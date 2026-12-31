//! SynaRoute Tauri 后端入口。
//! IPC 命令名与前端 src/lib/bridge.ts 严格对齐。

mod agent_tools;
mod account_discovery;
mod aggregate;
mod aggregate_phase;
mod balance;
mod codegraph; mod clock;
mod crypto;
mod diagnostics;
mod error;
mod events;
mod health;
mod http_ingress;
#[cfg(all(windows, target_arch = "x86_64"))] mod laya_runtime;
mod mcp;
#[cfg(all(feature = "native-acceptance", any(target_os = "linux", all(windows, target_arch = "x86_64", target_env = "msvc"))))]
pub mod native_acceptance;
mod model;
mod notification;
mod agent_access; mod app_manager; mod app_manager_window; mod app_manager_lifecycle; mod app_manager_catalog; mod app_manager_updates; mod app_manager_plan; mod app_manager_plan_command; mod app_manager_releases; mod app_manager_uninstall;
mod portable;
mod pricing;
mod proc;
mod proxy;
mod retrieval;
/// 转发诊断响应头（X-SynaRoute-*）。
mod route_meta;
#[path = "usage_commands.rs"] mod usage_commands; // 用量面板的 IPC 命令；抽出理由见该文件模块注释
mod client_dirs;
#[path = "client_resync.rs"] mod client_resync;
mod deeplink_import; // synaroute:// 深链接一键导入 Key；解析/预览/落盘编排见该文件模块注释
mod secret;
mod skills;
mod store;
mod tools;
mod tray_icon; mod title_bar; mod system_open;
mod upstream;
mod vendors;
mod usage_store;
mod usage_cost;
/// upstream 对外契约守卫。**必须放在 upstream 外面**才能真正验证可见性（详见该文件注释）。
#[cfg(test)]
mod upstream_api_surface;
/// 性能与内存实测探针（全 `#[ignore]`，不进常规测试；跑法见模块文档）。
mod perf_probe;
mod service;
mod update_watch; // 定时检查更新（30 分钟一轮）；为什么在后端见该文件模块注释
mod workdirs;
#[cfg(target_os = "linux")] pub mod headless;
use error::AppResult;
use mcp::McpManager;
use model::*;
use proxy::ProxyManager;
use std::sync::Arc;
use store::Store;
use tauri::Manager;

/// 全局应用状态
pub struct AppState {
    pub(crate) store: Arc<Store>,
    proxy: Arc<ProxyManager>,
    mcp: Arc<McpManager>,
}

#[tauri::command]
fn list_keys(state: tauri::State<AppState>, category_id: CategoryType) -> Vec<ProviderKey> {
    state.store.list_keys(category_id)
}

/// `sync_after` 成功后重建托盘。Key 的增删/启停/主次变化都会改变托盘「主 Key」子菜单的
/// 分类清单，而托盘菜单是一次性构建的、不重建就停在旧状态（2026-09-19 用户实报「新启用
/// 的 Key 托盘里那个分类仍不显示」）。无条件重建：没变化时重画同一份菜单无害，而漏建静默。
pub(crate) async fn resync<T>(app: &tauri::AppHandle, state: &AppState, r: AppResult<T>) -> AppResult<T> {
    let v = client_resync::sync_after(state, r).await?;
    let _ = rebuild_tray(app);
    Ok(v)
}

#[tauri::command]
async fn upsert_key(app: tauri::AppHandle, state: tauri::State<'_, AppState>, key: ProviderKey) -> AppResult<ProviderKey> {
    resync(&app, &state, service::save_key(&state.store, key)).await
}

/// 桌面端对外模型名**即时**体检（UX#4），供 KeyEditor 边打字边提示。
///
/// 刻意设计成**纯函数命令**：不收 `tauri::State`、不碰 store、全程不取任何 parking_lot 锁。
/// 它会随用户打字高频触发（防抖 250ms），若在这里取锁就会与转发热路径抢同一把锁。
///
/// 判据不在前端复刻：那是 50+ 条厂商名子串加一套词边界匹配，两份规则必然漂移，
/// 而漂移的两个方向都很糟——「界面说没问题、保存被拒」，或更糟的
/// 「界面放行、桌面端静默过滤掉」（后者表现为模型选择器为空，极难排查）。
#[tauri::command]
fn check_desktop_model_names(key: ProviderKey) -> crate::model::DesktopModelNameReport {
    crate::model::desktop_model_name_report(&key)
}

#[tauri::command]
async fn delete_key(app: tauri::AppHandle, state: tauri::State<'_, AppState>, key_id: String) -> AppResult<()> {
    resync(&app, &state, state.store.delete_key(&key_id)).await
}

/// 按需揭示已存明文密钥（供编辑器"眼睛"查看/续用）。
/// 注意：这会把明文返回给前端 WebView，仅用于本地单机自管密钥场景。
#[tauri::command]
fn reveal_secret(state: tauri::State<AppState>, key_id: String) -> AppResult<Option<String>> {
    // 这里必须解出 Zeroizing：返回值要过 IPC 序列化给前端。到这一步「明文进 WebView」
    // 已是该命令的既定语义（供编辑器眼睛查看），Zeroizing 保护的是**后端内部**那份副本的驻留时长。
    let Some(key) = state.store.get_key(&key_id) else {
        return Err(crate::error::AppError::NotFound(key_id));
    };
    Ok(state.store.secret_for_key(&key)?.map(|s| s.to_string()))
}

#[tauri::command]
fn save_secret(state: tauri::State<AppState>, key_id: String, secret: String) -> AppResult<()> {
    service::save_secret(&state.store, &key_id, &secret)
}

/// Reuse another ProviderKey's encrypted credential without exposing its value
/// to the frontend. The two keys retain independent models, priority and logs.
#[tauri::command]
fn set_secret_reference(
    state: tauri::State<AppState>,
    key_id: String,
    source_id: Option<String>,
) -> AppResult<()> {
    state.store.set_credential_ref(&key_id, source_id.as_deref())
}

/// 启用/停用某条 Key。
///
/// 编排（含「启用时为何要补一次探测」的完整理由）在 [`service::toggle_key`]。
/// 这里只负责它无法做的那件事：用 `AppHandle` 取 store 的 `Arc` 送进 `spawn`
/// （不能把 `tauri::State` 跨 await 送进去），并让探测**异步跑、不阻塞返回** ——
/// 它最长可达 8s，同步等待会让用户点一下开关就看到界面明显卡顿。
#[tauri::command]
async fn toggle_key(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    key_id: String,
    enabled: bool,
) -> AppResult<()> {
    if resync(&app, &state, service::toggle_key(&state.store, &key_id, enabled)).await? {
        let store = app.state::<AppState>().store.clone();
        tauri::async_runtime::spawn(async move {
            health::check_one(&store, &key_id).await;
        });
    }
    Ok(())
}

// ============ 主口令增强模式（FR-018 可选增强）============
//
// 默认走 Windows DPAPI（免口令、绑当前账户）。用户可改为「自己记口令」——由 Argon2id
// 从口令派生密钥加密整个密钥库（见 crate::crypto 与 crate::secret 的模块注释）。
//
// **模式的事实来源是密钥库文件本身**（有 master 头部即口令模式），不是 settings。
// settings.master_password_enabled 只是 UI 镜像，由下面几个命令与启动对账维护一致。

/// 主口令状态（是否启用 / 是否锁着）。前端每次进设置页与启动时读。
#[tauri::command]
fn get_master_password_state(state: tauri::State<AppState>) -> secret::MasterPasswordState {
    state.store.secrets.read().master_state()
}

/// 用主口令解锁本次进程。解锁前取不到任何密钥（转发会报「需解锁」）。
#[tauri::command]
fn unlock_master_password(state: tauri::State<AppState>, password: String) -> AppResult<()> {
    // 写锁在语句结束即释放，emit 在其后（纪律见 events::emit 文档）。
    state.store.unlock_secrets(&password)?;
    tracing::info!("密钥库已用主口令解锁");
    events::emit(events::Topic::Vault, None);
    Ok(())
}

/// 立即上锁（清掉进程内常驻的库密钥）。用于离开电脑前手动锁定。
#[tauri::command]
fn lock_master_password(state: tauri::State<AppState>) -> AppResult<()> {
    state.store.secrets.write().lock();
    events::emit(events::Topic::Vault, None);
    Ok(())
}

/// 启用主口令。编排（含「settings 镜像为何必须后写」）在 [`service::enable_master_password`]。
#[tauri::command]
fn enable_master_password(state: tauri::State<AppState>, password: String) -> AppResult<usize> {
    service::enable_master_password(&state.store, &password)
}

/// 关闭主口令：改回 DPAPI。需要输入当前主口令确认。
#[tauri::command]
fn disable_master_password(state: tauri::State<AppState>, password: String) -> AppResult<usize> {
    service::disable_master_password(&state.store, &password)
}

/// 修改主口令（旧口令验证 + 全库用新口令重新封装，含新盐与新校验串）。
#[tauri::command]
fn change_master_password(
    state: tauri::State<AppState>,
    old_password: String,
    new_password: String,
) -> AppResult<usize> {
    let n = state
        .store
        .secrets
        .write()
        .change_master_password(&old_password, &new_password)?;
    tracing::info!("主口令已修改，重新封装 {n} 条密钥");
    Ok(n)
}

/// 把某 Key 设为该分类的主 Key（优先级 0）。
///
/// 编排在 [`service::set_primary_key`]（重排规则、日志、幂等语义都在那里）；
/// 收尾走 [`resync`]，托盘「主 Key」子菜单的勾选随之更新（界面/托盘触发皆然）。
#[tauri::command]
async fn set_primary_key(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
    key_id: String,
) -> AppResult<bool> {
    resync(
        &app,
        &state,
        service::set_primary_key(&state.store, category_id, &key_id, service::PrimarySource::Ui),
    ).await
}

/// 上移 / 下移某 Key 的优先级（相邻交换 + 整列连续重编号）。
///
/// 收进后端而非让前端重编号后并发 `upsert_key`（旧实现）的三条理由：① **部分写入** —— 逐条
/// upsert 时若有一条对外名不合规被 `reject_desktop_key_with_unusable_model_names` 拒，其余已落盘 →
/// 优先级留重复值/空洞；② **报错方向错** —— 那次拒绝弹「某 Key 模型名不可服务」，与「调整顺序」
/// 无关、像排序坏了；③ **陈旧运行态** —— 整份 upsert 把旧 health 快照写回（熔断被静默解除）。
/// 与 `set_primary_key` 并列：重排规则只在 `Store` 里一份，托盘与界面共用。
#[tauri::command]
async fn move_key(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
    key_id: String,
    direction: String,
) -> AppResult<bool> {
    let up = match direction.as_str() {
        "up" => true,
        "down" => false,
        other => {
            return Err(crate::error::AppError::Invalid(format!(
                "方向只能是 up / down，收到 `{other}`"
            )))
        }
    };
    // 重排会改客户端默认模型（见 client_resync 模块头），也可能让主 Key 易主 → resync 收尾。
    resync(&app, &state, state.store.move_key(category_id, &key_id, up)).await
}

#[tauri::command]
async fn fetch_models(
    state: tauri::State<'_, AppState>,
    key_id: String,
) -> AppResult<Vec<ModelInfo>> {
    service::fetch_models_for_key(&state.store, &key_id).await
}

/// 用编辑器里正在填写的 Key 草稿（可能尚未保存）直接探测模型列表，不落盘。
/// 编排在 [`service::fetch_models_for_draft`]。
#[tauri::command]
async fn fetch_models_draft(
    state: tauri::State<'_, AppState>,
    key: ProviderKey,
    secret: Option<String>,
) -> AppResult<Vec<ModelInfo>> {
    service::fetch_models_for_draft(&state.store, &key, secret).await
}

#[tauri::command]
async fn check_health(state: tauri::State<'_, AppState>, key_id: String) -> AppResult<()> {
    health::check_one(&state.store, &key_id).await;
    Ok(())
}

// ============ 大脑聚合命令 ============

#[tauri::command]
fn get_brain_config(state: tauri::State<AppState>, category_id: CategoryType) -> BrainConfig {
    state.store.get_brain(category_id)
}

#[tauri::command]
fn save_brain_config(state: tauri::State<AppState>, config: BrainConfig) -> AppResult<()> {
    state.store.save_brain(config)
}

// ============ 代理生命周期命令 ============

#[tauri::command]
async fn get_proxy_state(state: tauri::State<'_, AppState>, category_id: CategoryType) -> AppResult<ProxyState> {
    let access = service::proxy_access::lock(category_id).await;
    let port = state.proxy.port_of(category_id);
    Ok(ProxyState {
        restore_pending: access.pending(),
        category_id,
        port,
        status: if port.is_some() { "running".into() } else { "stopped".into() },
        message: None,
    })
}

#[tauri::command]
async fn start_proxy(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
) -> AppResult<ProxyState> {
    let access = service::proxy_access::lock(category_id).await;
    access.allow_start()?;
    let port = state.proxy.start(category_id).await?;
    // 托盘图标要反映「是否有代理在跑」（FR-022），启停都得刷一次。
    let _ = rebuild_tray(&app);
    Ok(ProxyState {
        restore_pending: false,
        category_id,
        port: Some(port),
        status: "running".into(),
        message: None,
    })
}

#[tauri::command]
async fn stop_proxy(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
) -> AppResult<ProxyState> {
    let access = service::proxy_access::lock(category_id).await;
    state.proxy.stop(category_id);
    let _ = rebuild_tray(&app);
    Ok(ProxyState {
        restore_pending: access.pending(),
        category_id,
        port: None,
        status: "stopped".into(),
        message: None,
    })
}

/// 设置某分类代理的首选监听端口（粘滞固定端口）。
/// 编排（落盘 → 重启 → 重写客户端 config，以及为何用真实绑定端口）在
/// [`service::set_proxy_port`]。这里只补它做不到的：托盘菜单里那条「代理 · <端口>」
/// 标签要跟着更新。
#[tauri::command]
async fn set_proxy_port(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
    port: u16,
) -> AppResult<ProxyState> {
    let bound = service::set_proxy_port(&state.store, &state.proxy, category_id, port).await?;
    let _ = rebuild_tray(&app);
    // 状态**按实际运行态回报**，不硬编码 "running"：改端口对未运行的分类只落盘、不启动
    // （见 service::set_proxy_port），若这里恒报 running，前端状态条会显示「运行中」
    // 而代理其实没起来 —— 那正是本项目最忌讳的「界面说 A、实际 B」。
    let access = service::proxy_access::lock(category_id).await;
    let running = state.proxy.is_running(category_id);
    Ok(ProxyState {
        restore_pending: access.pending(),
        category_id,
        port: Some(bound),
        status: if running { "running".into() } else { "stopped".into() },
        message: None,
    })
}

/// 生成代理端点并写入目标工具配置（会先备份，dev-hard-rules）
#[tauri::command]
async fn apply_tool_config(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
) -> AppResult<String> {
    let result = service::apply_tool_config(&state.store, &state.proxy, category_id).await;
    let _ = rebuild_tray(&app);
    result
}

/// 只读预览：当前分类对应工具的配置路径 + 磁盘原文（token 脱敏）。
/// Claude CLI / 桌面 / Codex 路径与格式完全不同，前端按 category 展示，禁止混用字段名。
///
/// 需要 `state`：Codex 的漂移检测要拿「该分类当前应当生效的端点」比对 provider 表里的
/// base_url（见 `tools::codex::is_intact`）—— 只查非空是不够的，指着一个已死的旧端口
/// 会被判成接入完好而永不告警。
#[tauri::command]
fn get_tool_config_preview(
    state: tauri::State<AppState>,
    category_id: CategoryType,
) -> AppResult<tools::ToolConfigPreview> {
    let endpoint = service::expected_endpoint(&state.store, &state.proxy, category_id);
    tools::preview(category_id, &endpoint)
}

#[tauri::command]
async fn restore_tool_config(
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
) -> AppResult<String> {
    let mut access = service::proxy_access::lock(category_id).await;
    service::restore_client_config_keeping_mcp(&state.store, &state.mcp, category_id, &mut access).await
}

/// 「切回官方」：停止该分类代理 + 还原客户端配置，但**保留 MCP 注册**。
#[tauri::command]
async fn switch_to_official(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
) -> AppResult<()> {
    let result = service::switch_to_official(&state.store, &state.proxy, &state.mcp, category_id).await;
    let _ = rebuild_tray(&app);
    result
}

// ============ 日志 & 设置命令 ============

#[tauri::command]
fn list_events(state: tauri::State<AppState>, category_id: CategoryType) -> Vec<EventLogEntry> {
    state.store.list_events(category_id)
}

#[tauri::command]
fn list_all_events(state: tauri::State<AppState>) -> Vec<EventLogEntry> {
    state.store.list_all_events()
}

/// 读局域网接入令牌，供设置页显示 / 复制（B5）。**只读，不生成** ——
/// 生成点只有一个（开局域网时的 `ensure_token`），理由见 `lan_guard::read_lan_token_from`。
#[tauri::command]
fn get_lan_token(state: tauri::State<AppState>) -> Result<Option<String>, String> {
    crate::proxy::lan_guard::read_lan_token_from(&state.store)
}

/// 重新生成局域网接入令牌（B5）。**破坏性**：旧令牌立即失效，
/// 已配好的局域网客户端会开始 401，故前端必须先让用户确认。
#[tauri::command]
fn regenerate_lan_token(state: tauri::State<AppState>) -> Result<String, String> {
    crate::proxy::lan_guard::regenerate_lan_token_in(&state.store)
}

/// 某分类「最近一次失败」（error/failover），供分类页顶部常驻提示条用（UX#11）。
///
/// 为什么单开一个命令而不让前端复用 `list_all_events` 自己筛：那个接口返回全部 500 条，
/// 而分类页 5s 轮询一次 —— 为了显示一行摘要搬 500 条是把 P1-6 刚省下的开销又花回去。
/// 这里只回一条（或 None），`fresh_ms` 由调用方指定「多新才算最近」。
///
/// 单位统一用**毫秒**，与 `Store::recent_failure` 及 `EventLogEntry.ts` 一致。
/// （此处原先叫 `fresh_secs` 却把值原样传给按毫秒解释的 store 方法 —— 前端传 300 秒
/// 会被当成 300 毫秒，任何超过 0.3 秒的失败都被判为「不够新」而永不显示。
/// 这类单位错配不会报错、只会让功能静默失效，故两侧命名必须一致。）
#[tauri::command]
fn recent_failure(
    state: tauri::State<AppState>,
    category_id: CategoryType,
    fresh_ms: i64,
) -> Option<EventLogEntry> {
    state.store.recent_failure(category_id, fresh_ms)
}

/// 按事件 id 取链路快照（用户展开某行日志时才调）。
///
/// 列表接口刻意剥掉了 trace 正文：日志页每 2s 全量轮询，而单条 trace 的请求/响应体各受
/// `REQ_LOG_CAP`（65536 字符）约束，500 条满载可达数千万字符 —— 每 2s 搬一次会把界面拖卡，
/// 而这些正文只在用户展开某一行时才被看。故列表只带 `hasTrace` 布尔位、展开时按 id 单取。
///
/// 返回 None = 该条已被内存日志上限（MAX_EVENTS）挤出，前端提示「已滚出保留窗口」。
#[tauri::command]
fn get_event_trace(
    state: tauri::State<AppState>,
    event_id: String,
) -> Option<crate::model::RequestTrace> {
    state.store.event_trace(&event_id)
}

#[tauri::command]
fn get_settings(state: tauri::State<AppState>) -> AppSettings {
    state.store.get_settings()
}

/// 首启向导该不该显示（UX#1）。
///
/// `should_show` 的判据是「标记未完成 **且** 一条 Key 都没有」。加后一个条件是纵深防御：
/// 万一标记因为某种原因是 false 而用户其实已经配好了，也不该拿一个空向导挡住他。
#[tauri::command]
fn get_onboarding_state(state: tauri::State<AppState>) -> OnboardingState {
    // 两条独立语句：各自的锁随语句结束即释放，不会跨调用持有。
    let done = state.store.get_settings().onboarding_done.unwrap_or(false);
    let total_keys = state.store.total_key_count();
    OnboardingState {
        should_show: !done && total_keys == 0,
        done,
        total_keys,
    }
}

#[tauri::command]
fn set_onboarding_done(state: tauri::State<AppState>, done: bool) -> AppResult<()> {
    state.store.set_onboarding_done(done)
}

/// 自某时刻起该分类有没有真的收到过转发请求（首启向导第④步的正反馈）。
#[tauri::command]
fn first_request_since(
    state: tauri::State<AppState>,
    category_id: CategoryType,
    since_ms: i64,
) -> FirstRequestProbe {
    state.store.first_request_since(category_id, since_ms)
}

/// 保存用户偏好。入参是白名单类型 `UserPrefs` —— 后端自管字段（粘滞端口、MCP 注册记录、
/// 已选模型、密钥库模式镜像、开机自启动…）在类型上就不存在，前端连表达「我要改它」都做不到。
///
/// 此前这里是黑名单：`Store::save_settings` 内部逐个字段保留后端值。那出过 P0 ——
/// `auto_start` 不在名单里，切主题/切语言会把用户刚关掉的开机自启动重新装回系统。
///
/// **开机自启动已移出本命令**，改走专用的 `set_auto_start`：它伴随系统副作用（写注册表），
/// 而批量保存路径的入参是前端挂载时的旧快照 —— 凡「落盘之外还要动系统」的开关都不该待在
/// 那条路径上。
#[tauri::command]
fn save_settings(state: tauri::State<AppState>, settings: UserPrefs) -> AppResult<()> {
    state.store.save_settings(settings)
}

/// 只读扫描本机明确支持的 Claude Code / Codex 登录文件。
///
/// 发现结果只包含账号标识、邮箱、订阅类型、到期时间和来源，不返回任何 token、密钥或原始
/// JSON，也不把发现结果写入 Key 库或路由池。默认不自动执行，只由设置页按钮触发。
#[tauri::command]
fn discover_local_accounts(state: tauri::State<AppState>) -> account_discovery::AccountDiscoveryResult {
    account_discovery::discover(&state.store)
}

/// 关闭或重新开启本机订阅账号发现。
#[tauri::command]
fn set_account_discovery_enabled(state: tauri::State<AppState>, enabled: bool) -> AppResult<()> {
    state.store.set_account_discovery_enabled(enabled)
}

/// 切换「允许局域网访问代理」。**专用命令**，不走批量保存。
///
/// 与 `set_auto_start` 同一道理：这个开关有**系统副作用**（绑定地址 127.0.0.1 ↔ 0.0.0.0），
/// 只写配置不重建监听时，关掉开关后端口仍对整个局域网敞开 —— 界面说「已关闭」而实际没关，
/// 属安全方向的静默失效。故 `lan_exposure` 已从 `UserPrefs` 移出，物理上走不到批量保存那条路。
///
/// 编排（落盘 + 重启在跑的代理、为何不必重写客户端配置）在 [`service::set_lan_exposure`]。
/// 返回受影响的分类数，供 UI 提示。
#[tauri::command]
async fn set_lan_exposure(
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> AppResult<usize> {
    service::set_lan_exposure(&state.store, &state.proxy, enabled).await
}

/// 开机自启动开关（FR-025）。**专用命令**，不走批量保存。
///
/// 必须与系统状态同步落地，不能只存字段：此前只把 auto_start 写进 config.json、
/// 从无任何代码去注册自启动项，开关看起来生效了、重启后什么也不发生 ——
/// 一个静默失效的开关比「明确标注未完成」更坑。
///
/// 编排（三步顺序、回滚目标为何是落盘前的值、为何不用「配置值是否变化」做判据）在
/// [`service::toggle_auto_start`]。这里只负责把 `AppHandle` 包成它要的
/// [`service::AutostartToggle`]。
#[tauri::command]
async fn set_auto_start(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    enabled: bool,
) -> AppResult<()> {
    service::toggle_auto_start(&state.store, &PluginAutostart(&app), enabled)
}

/// 用 `tauri-plugin-autostart` 实现 [`service::AutostartToggle`]。
///
/// Windows 下写/删注册表 `Run` 键，跨平台由插件适配。插件对「已启用再 enable」不报错，
/// 满足接口要求的幂等性。
struct PluginAutostart<'a>(&'a tauri::AppHandle);

impl service::AutostartToggle for PluginAutostart<'_> {
    fn is_enabled(&self) -> Result<bool, String> {
        use tauri_plugin_autostart::ManagerExt;
        self.0.autolaunch().is_enabled().map_err(|e| e.to_string())
    }

    fn set(&self, enable: bool) -> Result<(), String> {
        use tauri_plugin_autostart::ManagerExt;
        let mgr = self.0.autolaunch();
        let r = if enable { mgr.enable() } else { mgr.disable() };
        r.map_err(|e| e.to_string())
    }
}

/// 注册自启动项时附加的启动参数：让被系统拉起的实例可自我识别。
///
/// 需求 FR-025 要求「开机自启动并**最小化到托盘**」。判据必须是这个参数，
/// **不能**用「`auto_start` 配置为真」——后者在用户手动双击时同样成立，那时把窗口藏起来
/// 会让人以为程序没启动。
const AUTOSTART_FLAG: &str = "--autostart";

/// 卸载前清理模式：由 NSIS 的 PREUNINSTALL 钩子拉起，还原三端客户端配置后退出
/// （见 `run()` 里 `--uninstall-cleanup` 分支的完整说明）。
const UNINSTALL_CLEANUP_FLAG: &str = "--uninstall-cleanup";

/// 本次进程是否由「开机自启动」拉起（据启动参数判定）。
fn launched_by_autostart<I, S>(args: I) -> bool
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    args.into_iter().any(|a| a.as_ref() == AUTOSTART_FLAG)
}

/// 设置某分类当前选定的「对外模型名」（应用内模型下拉专用）。
/// 走后端专用写入而非 save_settings —— 后者会被前端携带的陈旧 settings 快照顶回
/// （与 mcp_* 同一保全策略）。空串清除该分类选择，回到「透传客户端发来的模型名」。
/// 每请求实时读取，改选即时生效、免重启客户端。
#[tauri::command]
async fn set_active_model(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
    model: String,
) -> AppResult<()> {
    crate::tools::codex::select_model(&state.store, category_id, &model)?;
    // 主窗口下拉改选后，同步刷新托盘子菜单的勾选态（托盘菜单静态构建，需主动重建）。
    let _ = rebuild_tray(&app);
    Ok(())
}

/// 设置某分类的「默认推理强度」（方案 A，Codex 专用）。
/// Codex 对自定义 provider 不发 reasoning.effort，故由此配置在转发时补进请求体。
/// 取值 minimal/low/medium/high/xhigh；空串或 "off" 清除（回到不注入、保持现状）。
/// 后端自管字段，走专用命令直写，不随 save_settings 的陈旧快照覆盖。
#[tauri::command]
async fn set_active_effort(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
    effort: String,
) -> AppResult<()> {
    state.store.set_active_effort(category_id, &effort)?;
    // 主窗口改推理强度后，同步刷新托盘子菜单勾选态（与 set_active_model 对称，托盘菜单静态构建需主动重建）。
    let _ = rebuild_tray(&app);
    Ok(())
}

/// 重建托盘菜单：主窗口里改了 Key 模型列表 / 切了 active_model / 改了托盘开关后，
/// 前端调此命令让托盘子菜单候选与勾选态跟最新数据一致（托盘菜单不自动跟数据变）。
#[tauri::command]
async fn rebuild_tray_menu(app: tauri::AppHandle) -> AppResult<()> {
    let _ = rebuild_tray(&app);
    Ok(())
}

// ============ MCP 服务器 ============

/// MCP 服务器运行状态（供设置页展示连接指示灯）
#[tauri::command]
fn mcp_status(state: tauri::State<AppState>) -> McpStatus {
    service::mcp_status(&state.mcp)
}

/// 单分类接入 MCP 大脑聚合（Claude CLI=~/.claude.json、Codex=config.toml、桌面端=stdio）。
/// 编排（含服务未跑时先启动、端口回退时粘住实际端口）在 [`service::register_mcp_for_category`]。
#[tauri::command]
async fn register_mcp_for_category(
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
) -> AppResult<McpStatus> {
    service::register_mcp_for_category(&state.store, &state.mcp, category_id).await
}

/// 单分类断开：只从该分类客户端配置移除 synaroute，不停服务、不动其它分类。
#[tauri::command]
async fn unregister_mcp_for_category(
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
) -> AppResult<McpStatus> {
    service::unregister_mcp_for_category(&state.store, &state.mcp, category_id)
}

/// 启用/停用 MCP 并自动注册到「当前活跃分类」对应的工具。
/// 前端 MCP 开关走这里（携带 activeCategory），而非通用 save_settings。
/// 编排（含 enabled 落盘时序为何按启动结果决定）在 [`service::set_mcp_enabled`]。
#[tauri::command]
async fn set_mcp_enabled(
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
    enabled: bool,
    port: u16,
) -> AppResult<McpStatus> {
    service::set_mcp_enabled(&state.store, &state.mcp, category_id, enabled, port).await
}

/// 手动重启 MCP 服务。编排在 [`service::restart_mcp`]。
#[tauri::command]
async fn restart_mcp(state: tauri::State<'_, AppState>) -> AppResult<McpStatus> {
    service::restart_mcp(&state.store, &state.mcp).await
}

// ============ 版本与更新 ============

#[tauri::command]
fn get_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
async fn check_for_updates(app: tauri::AppHandle) -> AppResult<service::UpdateCheckResult> {
    use tauri_plugin_updater::UpdaterExt;
    let current_version = app.package_info().version.to_string();
    let updater = match app.updater() {
        Ok(u) => u,
        Err(e) => {
            return Ok(service::UpdateCheckResult {
                status: "error".into(),
                current_version,
                version: None,
                notes: None,
                error: Some(service::friendly_updater_error(&e.to_string())),
            });
        }
    };
    match updater.check().await {
        Ok(Some(u)) => Ok(service::UpdateCheckResult {
            status: "available".into(),
            current_version,
            version: Some(u.version.clone()),
            notes: u.body.clone(),
            error: None,
        }),
        Ok(None) => Ok(service::UpdateCheckResult {
            status: "up_to_date".into(),
            current_version,
            version: None,
            notes: None,
            error: None,
        }),
        Err(e) => Ok(service::UpdateCheckResult {
            // 不抛 Err：前端永远能渲染结果，避免仅靠 catch 字符串猜原因
            status: "error".into(),
            current_version,
            version: None,
            notes: None,
            error: Some(service::friendly_updater_error(&e.to_string())),
        }),
    }
}

/// 下载并安装已检测到的更新（需先 check 到 available）。安装后由插件触发重启。
#[tauri::command]
async fn install_update(app: tauri::AppHandle, state: tauri::State<'_, AppState>) -> AppResult<String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app
        .updater()
        .map_err(|e| error::AppError::Other(format!("{e}")))?;
    let update = updater
        .check()
        .await
        .map_err(|e| error::AppError::Other(service::friendly_updater_error(&e.to_string())))?
        .ok_or_else(|| error::AppError::Other("当前已是最新版本，无需安装".into()))?;
    let ver = update.version.clone(); store::routing::history::automatic(&state.store, "upgrade");
    update
        .download_and_install(|_chunk, _total| {}, || {})
        .await
        .map_err(|e| error::AppError::Other(format!("下载/安装更新失败: {e}")))?;
    Ok(format!("已安装 v{ver}，请重启应用完成更新"))
}

// ============ 文件目录选择 ============

#[tauri::command]
async fn pick_directory(app: tauri::AppHandle) -> Option<String> {
    use tauri_plugin_dialog::DialogExt;
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog().file().pick_folder(move |path| {
        let _ = tx.send(path.map(|p| p.to_string()));
    });
    rx.await.ok().flatten()
}

#[tauri::command]
fn get_default_log_dir() -> String {
    store::default_log_dir().to_string_lossy().into_owned()
}

/// 当前**实际生效**的日志目录（用户配了就用用户的，否则默认目录）。
///
/// 与 `get_default_log_dir` 的区别很重要：后者只给默认值，而用户可能改过。
/// 「打开日志目录」按钮必须打开真正在写的那个，否则用户对着空目录找不到日志。
#[tauri::command]
fn get_effective_log_dir(state: tauri::State<AppState>) -> String {
    state.store.effective_log_dir().to_string_lossy().into_owned()
}

/// 导出诊断报告（UX#12）：把排障要用的东西汇成**一个纯文本文件**，供用户报障时附上。
///
/// 报告正文的拼装（含「为何是纯文本而不是 zip」、包含/不含什么）在
/// [`service::build_diagnostics_report`]。这里只做它做不到的两件事：
/// 取包版本号（要 `AppHandle`）与弹保存对话框。
#[tauri::command]
async fn export_diagnostics(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> AppResult<Option<String>> {
    use tauri_plugin_dialog::DialogExt;

    let env = diagnostics::DiagnosticsEnv {
        app_version: app.package_info().version.to_string(),
        exe_path: std::env::current_exe()
            .map(|p| p.display().to_string())
            .unwrap_or_else(|_| "?".into()),
        proxy: CategoryType::ALL.iter().map(|c| (*c, state.proxy.is_running(*c), state.proxy.port_of(*c))).collect(),
        claude_cli_endpoint: service::expected_endpoint(&state.store, &state.proxy, CategoryType::ClaudeCli),
    };
    let report = diagnostics::build_diagnostics_report(&state.store, &env);

    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("保存 SynaRoute 诊断报告")
        .set_file_name(diagnostics::diagnostics_file_name())
        .add_filter("文本文件", &["txt"])
        .save_file(move |p| {
            let _ = tx.send(p);
        });
    let Some(path) = rx.await.ok().flatten() else {
        return Ok(None); // 用户取消，不算错误
    };
    let path = path.to_string();
    std::fs::write(&path, report.as_bytes())
        .map_err(|e| error::AppError::Other(format!("写入诊断报告失败（{path}）: {e}")))?;
    Ok(Some(path))
}

/// 准备「打开日志目录」（UX#13）：确保目录存在并返回其绝对路径，由**前端**调 shell 插件打开。
///
/// 为什么后端不直接开：项目既有做法是前端 `@tauri-apps/plugin-shell` 的 `open`
/// （见 AboutPage 打开外链那处的注释），且后端的 `shell().open` 已被标记废弃。
/// 保持单一做法，避免两套外部打开路径。
///
/// 目录先创建：一条日志都没写过时它还不存在，直接交给资源管理器会报「找不到路径」。
///
/// ⚠️ **MSIX 虚拟化注意**：返回的是**当前进程视角**的路径。若 SynaRoute 由有包身份的进程
/// （如 Claude Code）启动，`%APPDATA%` 会被重定向到包内私有副本，用户看到的将是那份虚拟副本
/// 而非双击启动时的真实目录。故 UI 必须**同时显示这个绝对路径全文**（见设置页），
/// 让用户能核对自己看的是哪一份——这是 CLAUDE.md 里「平行宇宙」惨案的复发防线。
#[tauri::command]
fn prepare_log_dir(state: tauri::State<AppState>) -> AppResult<String> {
    let dir = state.store.effective_log_dir();
    std::fs::create_dir_all(&dir).map_err(|e| {
        error::AppError::Other(format!("创建日志目录失败（{}）: {e}", dir.display()))
    })?;
    Ok(dir.to_string_lossy().into_owned())
}

/// 建目录**并**在系统文件管理器里打开它。返回实际打开的绝对路径（供 UI 回显核对）。
///
/// 🔴 **必须由 Rust 端打开**：前端调 shell 插件的 `open` 会对**来自 JS** 的路径做 scope 正则
/// 校验（默认正则只放行 mailto/tel/https），Windows 路径 `C:\Users\…\logs` 匹配不上、生产里
/// 100% 返回 `Error::Validation` —— 按钮一按就报错，而关于页的 `https://` 外链却正常，掩盖真因。
/// Rust 端 `shell.open(path, None)` 传 scope `None` → 不做校验，也更安全（不必放宽那条防 JS
/// 任意打开文件的正则）。顺带把「建目录 + 打开」并成一次 IPC：分开时中间失败会让前端去打开一个
/// 还不存在的懒创建目录。
#[tauri::command]
fn open_log_dir(app: tauri::AppHandle, state: tauri::State<AppState>) -> AppResult<String> {
    let dir = state.store.effective_log_dir();
    std::fs::create_dir_all(&dir).map_err(|e| {
        error::AppError::Other(format!("创建日志目录失败（{}）: {e}", dir.display()))
    })?;
    let path = dir.to_string_lossy().into_owned();
    system_open::open(&app, &path)
        .map_err(|e| error::AppError::Other(format!("打开日志目录失败（{path}）: {e}")))?;
    Ok(path)
}

// ============ 配置导入 / 导出（FR-021）============
//
// 编排在 [`service`]：导出体不含 DPAPI 密文（绑当前 Windows 账户、换机解不出），
// 含密钥导出改用用户口令重新加密。这里三条命令只负责弹文件对话框 —— 那是唯一
// 需要 AppHandle、也唯一无法单测的部分。

/// 让用户选一个导出文件并**只做校验与预检**（不改任何配置）。
/// 返回 (文件路径, 预检信息)；用户取消时返回 None。
#[tauri::command]
async fn pick_and_preview_import(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> AppResult<Option<(String, portable::ImportPreview)>> {
    use tauri_plugin_dialog::DialogExt;
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("选择要导入的 SynaRoute 配置")
        .add_filter("SynaRoute 配置", &["json"])
        .pick_file(move |p| {
            let _ = tx.send(p);
        });
    let Some(path) = rx.await.ok().flatten() else {
        return Ok(None);
    };
    let path = path
        .into_path()
        .map_err(|e| error::AppError::Other(format!("解析文件路径失败: {e}")))?;
    let preview = portable::file::preview_in_background(Arc::clone(&state.store), path.clone()).await?;
    Ok(Some((path.display().to_string(), preview)))
}

/// 执行导入。`path` 来自 `pick_and_preview_import`；`mode` 由用户当场选。
/// 编排在 [`service::apply_import_config`]；整份换 Key → 清单集合必变，故也过 `sync_after`。
#[tauri::command]
async fn apply_import_config(
    state: tauri::State<'_, AppState>,
    path: String,
    mode: portable::ImportMode,
    password: Option<String>, allow_legacy_secrets: Option<bool>,
) -> AppResult<portable::ImportReport> {
    client_resync::sync_after(&state, portable::file::import_in_background(Arc::clone(&state.store), path, mode, password, allow_legacy_secrets.unwrap_or(false)).await).await
}

/// 统计孤儿密钥条数（P2-3）：密钥库里有、但配置里已无对应 Key 的残留。
///
/// 只读命令。用于在设置页告知用户「检测到 N 条可清理的旧密钥」，由用户点确认再执行
/// [`prune_orphan_secrets`] —— 刻意不做启动时静默清理：删密钥不可逆，
/// 而残留孤儿本身是无害的（只占空间），不值得用「自动删」去换那点整洁。
#[tauri::command]
fn count_orphan_secrets(state: tauri::State<AppState>) -> usize {
    state.store.count_orphan_secrets()
}

/// 清理孤儿密钥（P2-3）。**破坏性操作**：编排（先备份再删、备份失败即放弃）在
/// [`service::prune_orphan_secrets`]。
#[tauri::command]
fn prune_orphan_secrets(state: tauri::State<AppState>) -> AppResult<usize> {
    service::prune_orphan_secrets(&state.store)
}

// ============ 厂商预设命令 ============

#[tauri::command]
fn list_vendors(state: tauri::State<AppState>) -> Vec<Vendor> {
    state.store.list_vendors()
}

#[tauri::command]
fn upsert_vendor(state: tauri::State<AppState>, vendor: Vendor) -> AppResult<Vendor> {
    state.store.upsert_vendor(vendor)
}

#[tauri::command]
fn delete_vendor(state: tauri::State<AppState>, vendor_id: String) -> AppResult<()> {
    state.store.delete_vendor(&vendor_id)
}

/// 检索文件（供前端预览用）
#[tauri::command]
async fn retrieve_files(
    work_dir: String,
    query: String,
    max_tokens: Option<u32>,
) -> AppResult<Vec<retrieval::RetrievedFile>> {
    retrieval::retrieve(&work_dir, &query, max_tokens.unwrap_or(50_000)).await
}

/// 检测其他 AI 工具中最近使用的项目目录（Claude CLI + Codex），按最近使用时间排序。
#[tauri::command]
fn detect_recent_workdirs() -> AppResult<Vec<workdirs::RecentWorkdir>> {
    workdirs::scan()
}

/// 目录解析的**唯一**入口（本文件内两个 codegraph 命令共用）。
///
/// 🔴 **前端不许传目录，两个命令刻意都不收 `work_dir`**：① 前端自算目录要复刻
/// [`aggregate::write::resolve_writable_work_dir`] 的优先级，本仓为这类跨语言复刻栽过多次，
/// 且这里漂移**静默**（前端算出 `undefined` → 后端报「索引状态未知」→ 让用户去设一个已设好的目录）；
/// ② `codegraph_init` 收任意路径 = 任意目录写入原语（会建 `.codegraph/`），收回后端解析就没这个面。
/// 用**写**路径口径（建索引要在项目里创建目录），代价是「没勾自动跟随也没填目录」时报「未知」而
/// 检索仍兜底工作 —— 刻意分叉、方向安全（少说而非多说）。
fn codegraph_dir(state: &tauri::State<AppState>, category_id: CategoryType) -> Option<String> {
    let brain = state.store.get_brain(category_id);
    aggregate::write::resolve_writable_work_dir(&brain)
}

/// 检测 codegraph 可用状态（未安装 / 孤岛 / 索引未知 / 未索引 / 就绪）。
///
/// 返回 `AppResult` 而非裸枚举**不是风格选择**：Tauri 要求「入参含引用的 async 命令必须返回
/// `Result`」（`State<'_, _>` 就是引用），写成裸枚举编译不过。这一层永远是 `Ok`。
#[tauri::command]
async fn detect_codegraph(
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
) -> AppResult<codegraph::CodegraphState> {
    let dir = codegraph_dir(&state, category_id).map(std::path::PathBuf::from);
    Ok(codegraph::detect(dir.as_deref()).await)
}

/// 为当前判定的项目建立 codegraph 索引（`codegraph init <path>`）。
/// 会在项目根创建 `.codegraph/`（SQLite 索引，纯本地、不出网）。
#[tauri::command]
async fn codegraph_init(
    state: tauri::State<'_, AppState>,
    category_id: CategoryType,
) -> AppResult<String> {
    let dir = codegraph_dir(&state, category_id)
        .ok_or_else(|| error::AppError::Invalid("未设置工作目录，且未从会话历史检测到活跃项目".into()))?;
    codegraph::init_project(std::path::Path::new(&dir))
        .await
        .map_err(error::AppError::Invalid)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // 桌面端 / Codex 的大脑聚合走 stdio MCP：客户端以子进程拉起
    // `synaroute.exe --mcp-stdio --mcp-category=<分类>`，用 stdin/stdout 传 JSON-RPC。
    // 此模式不启动 Tauri UI、不开窗口、不监听端口，读到 stdin EOF 即退出。必须最先判定。
    if std::env::args().any(|a| a == mcp::stdio::MCP_STDIO_FLAG) {
        // 转发模式：不初始化 Store（避免读到 MSIX 虚拟化的错误配置宇宙——被 Codex 桌面端等
        // 打包应用拉起时，子进程读的是包容器里的空/旧配置）。tools/call 转发到运行中主应用的
        // HTTP MCP 端口，由持有真实配置的主应用执行聚合。TCP 端口不受 MSIX 虚拟化影响。
        let rt = tokio::runtime::Runtime::new().expect("tokio rt");
        rt.block_on(mcp::stdio::run_stdio());
        return;
    }

    // 卸载前清理：NSIS 的 PREUNINSTALL 钩子拉起 `synaroute.exe --uninstall-cleanup`。
    // 不启动 UI、不监听端口，把三端客户端配置还原成接入前的样子后立即退出。
    //
    // **为什么必须有**：接入会改写用户的 `~/.claude/settings.json`、
    // `~/.codex/{config.toml,auth.json}` 与桌面端 gateway 档，而还原只在「停止代理 / 切官方」时
    // 发生。直接卸载不经过那条路径（卸载器只删自己的文件、不会拉起应用还原）→ 配置留在指向
    // `127.0.0.1:47100` 的状态、端口已无人监听、客户端直接连不上，而用户几乎不可能把
    // 「Claude Code 用不了」联想到「我昨天卸载了 SynaRoute」。Codex 更糟：`auth.json` 仍是
    // 占位 key，官方 OAuth 登录不会自动回来。
    //
    // 与 `--mcp-stdio` 同样**不初始化 Store**：`tools::restore` 只依赖 CategoryType，
    // 不需要配置；且避免读到 MSIX 虚拟化的错误配置宇宙。
    if std::env::args().any(|a| a == UNINSTALL_CLEANUP_FLAG) {
        for category in CategoryType::AUTO_CONFIG {
            // 逐个独立：一个分类失败绝不能挡住其余两个，更不能让卸载流程失败。
            // 未接入过的分类走到这里会返回「无备份，无需还原」，本就是幂等的。
            match tools::restore(category) {
                Ok(msg) => eprintln!("[{}] {msg}", category.as_str()),
                Err(e) => eprintln!(
                    "[{}] 还原失败（可手动检查该客户端的配置文件）: {e}",
                    category.as_str()
                ),
            }
            // MCP 注册写的是**另一组文件**，restore 管不到它：
            //   - CLI：`~/.claude.json` 的 `mcpServers.synaroute`（restore 只动 settings.json）
            //   - 桌面端：`Claude-3p/claude_desktop_config.json` 的 `mcpServers`
            //     （restore_desktop_steps 只改同文件的 deploymentMode 键）
            // 不摘的话，卸载后 CLI 每开一次会话都去连已无人监听的端口（`/mcp` 里恒为
            // failed），桌面端每次启动都去拉起一个**已被删除的 exe** —— 而此时应用已经
            // 不在了，用户没有任何界面入口能摘掉它，只能手工编辑 JSON。
            match tools::unregister_mcp_client(category) {
                Ok((msg, _)) => eprintln!("[{}] {msg}", category.as_str()),
                Err(e) => eprintln!(
                    "[{}] 摘除 MCP 注册失败（可手动删除该客户端配置里的 synaroute 项）: {e}",
                    category.as_str()
                ),
            }
        }
        // 用 eprintln! 而非 tracing：此时 subscriber 尚未初始化。
        // 永远正常返回 —— 还原失败不该把卸载器卡住或让它报错退出。
        return;
    }

    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info".into()),
        )
        .init();

    let store = Arc::new(Store::init().expect("初始化配置失败"));
    // 永久启动自检：每个实例自报「实际配置路径 / keys 数 / 用户 / exe 路径」到共享日志。
    // 背景：曾出现同一 exe 在不同启动方式下读到不同配置世代（UI 4 条 vs 磁盘 6 条），
    // 此日志让任意实例可肉眼对比运行环境差异，杜绝该类问题再变成无头案。
    {
        let (cfg_path, key_count) = store.config_fingerprint();
        store.append_event(
            CategoryType::ClaudeCli,
            "system",
            None,
            &format!(
                "启动自检 · 配置={cfg_path} · keys={key_count} · 用户={} · exe={}",
                std::env::var("USERNAME").unwrap_or_else(|_| "?".into()),
                std::env::current_exe()
                    .map(|p| p.display().to_string())
                    .unwrap_or_else(|_| "?".into()),
            ),
        );
    }
    // 清理超过保留期的旧日志文件（按文件名日期判，best-effort）。
    // 放在启动自检**之后**：那条自检日志是今天的文件，不受清理影响，
    // 而先清理再自检会让「清理了 N 个文件」这条 info 落在旧文件被删之前，读日志时顺序更自然。
    store.cleanup_old_logs();
    let proxy = Arc::new(ProxyManager::new(store.clone()));
    let mcp = Arc::new(McpManager::new(store.clone()));

    // 注意：MCP 自启动移到下方 setup() 里、跑在 Tauri 托管运行时上（生命周期与应用一致）。
    // 早期版本在此处用 std::thread + 临时 Runtime + block_on(mcp.start())：start() 只 spawn
    // accept 循环便返回，临时 Runtime 随即 drop → accept 任务连同监听器被取消，
    // 端口不再监听而状态显示 running（自启动的 MCP 形同虚设）。**别把定时任务改回这个形状。**

    // 后台定时健康检查（arch-decisions §6）。间隔由用户配置（AppSettings.health_check_interval_secs，
    // 默认 60s），每轮结束后重新读取最新配置，改设置即时生效、无需重启。设 10s 下限防误配把上游打爆。
    {
        let store_bg = store.clone();
        std::thread::spawn(move || {
            let rt = tokio::runtime::Runtime::new().expect("tokio rt");
            rt.block_on(async move {
                const MIN_INTERVAL_SECS: u64 = 10;
                // 间隔为 0 = 用户关闭定时健康检查（有的用户不需要后台探测）。此时不探测，
                // 只按此固定节奏轮询配置，用户在设置里改回非 0 档后最多这么久即恢复自动探测。
                const DISABLED_POLL_SECS: u64 = 30;
                loop {
                    // 健康态合并落盘（P1-3 后半）：转发热路径的 record_live_* 只标脏，
                    // 真正的 20KB 序列化 + atomic_write 挪到这个后台线程上做。
                    //
                    // 放在这里（而非另起一个线程）是因为本循环已经是「周期性、可容忍延迟、
                    // 不在请求路径上」的现成载体；另起线程只是多一个要管生命周期的东西。
                    // 注意它在 `interval == 0`（用户关闭定时探测）时也必须继续执行——
                    // 熔断态由**真实流量**驱动，与探测开关无关，否则关掉探测就永不落盘了。
                    store_bg.flush_health_if_dirty();

                    let interval = store_bg.get_settings().health_check_interval_secs;
                    if interval == 0 {
                        // 关闭：跳过本轮探测（保留各 Key 现有健康态，不改动），仅轮询配置等待重新开启。
                        tokio::time::sleep(std::time::Duration::from_secs(DISABLED_POLL_SECS)).await;
                        continue;
                    }
                    let period =
                        std::time::Duration::from_secs(interval.max(MIN_INTERVAL_SECS));
                    // 一轮扫全部分类（P2-4）：三分类的 Key 拉平成一个任务流做有界并发，
                    // 而非「分类串行 + 分类内逐 Key 串行」那样两层串行叠加。
                    //
                    // 整轮套 timeout(period)：保证**轮次不重叠**。旧实现下 6 条不可达的 Key
                    // 一轮要 180s，长于默认 60s 间隔 → 轮次首尾相接、后台永不空闲。
                    // 超时即放弃本轮剩余探测（下一轮会重来），不留悬挂任务。
                    if tokio::time::timeout(period, health::check_all_categories(&store_bg))
                        .await
                        .is_err()
                    {
                        tracing::warn!(
                            "健康探测一轮未在 {:?} 内完成，已跳过剩余项（下一轮重试）",
                            period
                        );
                    }
                    // 每轮结束重读最新配置，改设置即时生效；设 10s 下限防误配把上游打爆。
                    tokio::time::sleep(period).await;
                }
            });
        });
    }

    // 用量累计定时落盘。**刻意不搭健康探测那趟车**：那趟车的周期跟着用户配的
    // `health_check_interval_secs` 走，用户设 3600s 就一小时才落一次盘；设 0（关闭探测）
    // 更是只剩 30s 轮询空转。用量的丢失窗口不该被探测设置牵着走，故用固定节奏独立一趟。
    //
    // 只在**有变更**时才真的写盘（`flush_usage_if_dirty` 先查脏标记），空闲期零 I/O
    // —— 用户明确担心过持续写盘伤 SSD，这里不能变成每 30s 一次的无条件写。
    {
        let store_bg = store.clone();
        let proxy_bg = proxy.clone();
        std::thread::spawn(move || {
            let rt = tokio::runtime::Runtime::new().expect("tokio rt");
            rt.block_on(async move {
                loop {
                    tokio::time::sleep(std::time::Duration::from_secs(store::USAGE_FLUSH_INTERVAL_SECS)).await;
                    store_bg.flush_usage_if_dirty();
                    // 代理运行态快照（恢复上次启用状态用）。搭这条现成线程而不另起一条：
                    // 本循环已经是「周期性、可容忍延迟、不在请求路径上」的载体。
                    // 内部比对不同才落盘，无变化零 I/O —— 空闲的应用不会因此每分钟写一次盘。
                    service::snapshot_running_proxies(&store_bg, &proxy_bg);
                }
            });
        });
    }

    // 余额闸门（B4）/ Codex config.toml 外部改动监听 / 在线单价表：线程与节奏都收在各自模块里。**刻意各自
    // 独立一趟**的三条理由（关掉探测会一起停 / 周期被探测间隔牵着走 / 吃掉那一轮的 timeout 预算）见 balance_gate。
    health::balance_gate::spawn_background(store.clone());
    tools::codex::codex_watch::spawn_background(store.clone());
    pricing::online::spawn_background(&store);

    tauri::Builder::default()
        // 单实例：再次启动时聚焦已有窗口，避免开多个进程（必须最先注册）。
        // 🔴 Windows 上深链接是作为**第二次启动的 argv** 到达的（不走 on_open_url），
        // 由 single-instance 转发到这里 —— 故必须在此扫 args 里的 synaroute:// URL 并处理，
        // 否则「应用已在跑时点链接」这条最常见的路径完全不生效（且失效是静默的）。
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            show_main_window(app);
            if let Some(url) = args.iter().find(|a| a.starts_with("synaroute://")) {
                deeplink_import::handle_deeplink(app, url);
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        // 开机自启动（FR-025）。`--autostart` 参数让被系统拉起的实例可自我识别，
        // 据此最小化到托盘（见 setup 与 [`launched_by_autostart`]）。
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![AUTOSTART_FLAG]),
        ))
        .manage(AppState { store, proxy, mcp })
        .setup(|app| {
            build_tray(app.handle())?;
            // 状态推送（UX#5）。必须在这里装 —— Store/ProxyManager/后台探测线程都在
            // tauri::Builder 之前就构造好了，那时还没有 AppHandle（详见 events.rs 模块注释）。
            // 装好之前的 emit 是空操作，不会 panic。
            events::init(app.handle());
            let state = app.state::<AppState>();

            // 三项启动对账。编排都在 [`service`]，这里只按顺序调 ——
            // 三者的**方向不同**，别照着其中一个去改另一个：
            // - 主口令：以**密钥库**为准修配置（事实来源是 secrets.enc 里有无 master 头部）
            // - 首启向导：以**当前 Key 数**一次性定下（老配置里没这个字段）
            // - 开机自启动：以**配置**为准修系统（事实来源是用户在设置页的选择）
            service::reconcile_master_password_flag(&state.store);
            match state.store.reconcile_onboarding_flag() {
                Ok(Some(v)) => tracing::info!("首启向导标记已对账为 {v}（据当前 Key 数判定）"),
                Ok(None) => {}
                Err(e) => tracing::warn!("首启向导标记对账失败: {e}"),
            }
            service::reconcile_auto_start(&state.store, &PluginAutostart(app.handle()));

            // 定时检查更新（30 分钟一轮，先睡后查）。**必须在 setup 里起**（要 AppHandle 才拿得到 updater）；不做前端定时器 / 不搭探测车的理由见该模块文档。
            update_watch::spawn_background(app.handle().clone(), state.store.clone()); store::decision::laya_local::autostart_on_launch(); // 用户开启时启动已装好的 Laya，永不安装

            deeplink_import::setup(app.handle());

            // 随系统启动时最小化到托盘（FR-025 需求原文要求）。判据是启动参数里有
            // `--autostart`（注册自启动项时带上的），而非「auto_start 为真」——
            // 后者在用户手动双击时也成立，那时把窗口藏起来会让人以为程序没启动。
            if launched_by_autostart(std::env::args()) {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
                tracing::info!("随系统启动，已最小化到托盘（{AUTOSTART_FLAG}）");
            }

            // 内置 MCP 服务器：用户已启用则随应用启动（Q8），端口取自设置（默认 9527，Q7）。
            // 跑在 Tauri 托管运行时上，理由见上面 run() 里那段注释。
            //
            // 现读而不用上面的快照：三项对账刚改过 settings（虽然都不碰 mcp_enabled），
            // 在 setup 里留一份「对账前的旧快照」正是本项目出过 P0 的形状。
            if state.store.get_settings().mcp_enabled {
                let mcp_bg = state.mcp.clone();
                let store_bg = state.store.clone();
                tauri::async_runtime::spawn(async move {
                    service::start_mcp_on_launch(&store_bg, &mcp_bg).await;
                });
            }

            // 恢复上次在跑的代理分类：用户上次启用过，下次开应用（含开机自启动）就该继续，
            // 不必每次手点。与 `--autostart` 无关 —— 手动双击同样要恢复。
            //
            // 放在 MCP 之后、同样 spawn 到 Tauri 托管运行时：恢复要逐个 await
            // （每个分类都要绑端口 + 写客户端配置），不能阻塞 setup 让窗口迟迟不出来。
            {
                let store_bg = state.store.clone();
                let proxy_bg = state.proxy.clone();
                let app_bg = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    let _ = tauri::async_runtime::spawn_blocking(tools::claude_restore::recover_on_launch).await;
                    let restored = service::restore_proxies_on_launch(&store_bg, &proxy_bg).await;
                    // 托盘图标按「是否有代理在跑」灰度化（FR-022），恢复完必须刷一次，
                    // 否则托盘显示「全停」而实际在跑。
                    if restored > 0 {
                        let _ = rebuild_tray(&app_bg);
                    }
                });
            }
            Ok(())
        })
        // 关闭窗口 = 隐藏到托盘（后台代理继续运行），而非退出进程。
        // 真正退出走托盘菜单「退出」→ app.exit(0)（不触发本事件）。
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            list_keys,
            upsert_key,
            check_desktop_model_names,
            delete_key,
            save_secret,
            set_secret_reference,
            deeplink_import::deeplink_import_peek,
            deeplink_import::deeplink_import_apply,
            deeplink_import::deeplink_import_discard,
            reveal_secret,
            toggle_key,
            store::key_flags::set_key_allow_in_aggregate,
            fetch_models,
            fetch_models_draft,
            check_health, proxy::key_chat::test_key_conversation,
            get_brain_config,
            save_brain_config,
            get_proxy_state, proxy::active_requests::list_active_requests, proxy::active_requests::stop_active_request, proxy::active_requests::route_activity,
            start_proxy,
            stop_proxy,
            set_proxy_port,
            apply_tool_config,
            get_tool_config_preview,
            agent_access::agent_config, app_manager::list_managed_apps, app_manager::install_managed_app, app_manager::open_managed_app_window, app_manager::get_managed_app_window_command, app_manager_lifecycle::check_managed_app_updates, app_manager_lifecycle::update_managed_app, app_manager_lifecycle::uninstall_managed_app, app_manager_lifecycle::get_app_uninstall_plan,
            restore_tool_config,
            switch_to_official,
            list_events,
            list_all_events, store::event_feed::list_event_delta,
            get_lan_token, regenerate_lan_token,
            usage_commands::get_token_usage, usage_commands::get_usage_since, usage_commands::get_daily_usage, usage_commands::get_usage_with_cost,
            usage_commands::get_pricing_status, usage_commands::get_daily_cost, usage_commands::purge_key_usage,
            tools::env_conflicts::detect_env_conflicts, tools::env_conflicts::remove_env_conflicts,
            tools::codex::codex_catalog::get_codex_config_model,
            tools::agent_sessions::list_agent_sessions, tools::agent_sessions::delete_agent_session, tools::codex::codex_sessions::trash::delete_codex_session_with_undo, tools::codex::codex_sessions::trash::undo_codex_session_delete, tools::codex::codex_sessions::ops::list_codex_sessions, tools::codex::codex_sessions::ops::delete_codex_sessions, tools::codex::codex_sessions::ops::export_codex_session_markdown, tools::codex::codex_sessions::ops::open_codex_exports_dir, tools::codex::codex_sessions::archive::set_codex_sessions_archived,
            tools::codex::codex_sessions::sync::list_codex_provider_targets, tools::codex::codex_sessions::sync::sync_codex_sessions, tools::codex::codex_sessions::sync::set_codex_session_auto_sync, tools::codex::codex_sessions::sync::audit_codex_session_index, tools::codex::codex_sessions::sync::prune_codex_session_index, tools::codex::codex_sessions::maintenance::preview_codex_session_id_repair, tools::codex::codex_sessions::maintenance::apply_codex_session_id_repair,
            health::balance_gate::query_key_balance,
            show_main_window_cmd,
            recent_failure,
            get_event_trace,
            get_settings,
            save_settings,
             discover_local_accounts,
             set_account_discovery_enabled,
            set_auto_start,
            set_lan_exposure,
            get_onboarding_state,
            set_onboarding_done,
            first_request_since,
            set_active_model,
            set_active_effort,
            rebuild_tray_menu,
            mcp_status,
            set_mcp_enabled,
            register_mcp_for_category,
            unregister_mcp_for_category,
            restart_mcp,
            get_app_version, title_bar::tint_title_bar,
            check_for_updates,
            install_update,
            pick_directory,
            get_default_log_dir,
            get_effective_log_dir,
            prepare_log_dir,
            open_log_dir, system_open::open_external_url,
            export_diagnostics, diagnostics::resilience::resilience_overview, tools::overview::routing_overview, store::routing::routing_policies, store::routing::save_routing_policy, store::routing::clear_routing_sessions, store::routing::routing_models, store::routing::privacy::preview_sensitive_content, store::routing::scenes::save_routing_scene, store::routing::scenes::delete_routing_scene, store::routing::scenes::preview_routing_scene, store::routing::scenes::apply_routing_scene, store::routing::scenes::sync_routing_clients,
            store::shared_config::build_shared_template, store::shared_config::preview_shared_template,
            store::shared_config::save_shared_template, store::shared_config::apply_shared_template, store::shared_config::undo_shared_template,
            portable::export_config, portable::sanitize::sanitize_legacy_backup,
            pick_and_preview_import, store::routing::insights::routing_insights, store::routing::library::agent_library, store::routing::library::sync_agent_library, mcp::hub::probe_agent_server, mcp::managed::manage_agent_server, store::routing::simulator::simulate_route,
            apply_import_config, store::routing::history::config_history, mcp::hub::agent_service_stats, store::routing::scenes::activate_workspace,
            count_orphan_secrets, store::routing::insights::save_cost_report, tools::codex::codex_sessions::ops::memory_source,
            prune_orphan_secrets,
            list_vendors,
            upsert_vendor,
            delete_vendor,
            store::decision::get_decision_config, store::decision::save_decision_config, store::decision::native_discovery::native_defaults, store::decision::native::native_open, store::decision::native::native_snapshot, store::decision::native::native_turn, store::decision::native::native_approve, store::decision::native::native_close, store::decision::laya_local::laya_local_status, store::decision::laya_local::laya_local_start, store::decision::laya_local::laya_local_stop, store::decision::laya_local::laya_local_set_autostart, store::decision::laya_local::laya_local_set_mirror, store::decision::laya_local::laya_local_sync_endpoints, store::decision::laya_local::laya_local_set_backend, store::decision::laya_local::laya_local_import_bundle, store::decision::laya_local::laya_local_rollback_bundle,
            aggregate::aggregate_plan,
            aggregate::aggregate_execute,
            aggregate::aggregate_write,
            retrieve_files,
            detect_recent_workdirs,
            detect_codegraph,
            codegraph_init,
            set_primary_key,
            move_key, store::key_order::reorder_key,
            get_master_password_state,
            unlock_master_password,
            lock_master_password,
            enable_master_password,
            disable_master_password,
            change_master_password,
            skills::commands::get_skill_catalog, skills::commands::import_skill, skills::commands::import_skills, skills::commands::set_skill_target, skills::commands::adopt_skill_target, skills::commands::uninstall_skill, skills::commands::get_skill_repos, skills::commands::save_skill_repo, skills::commands::remove_skill_repo, skills::commands::discover_available_skills, skills::commands::search_skills_sh, skills::commands::install_remote_skill,
            skills::commands::install_skill_zip, skills::commands::pick_skill_zip, skills::export::export_skill_zip, skills::commands::check_skill_updates, skills::commands::update_skills, skills::commands::batch_skills, skills::commands::preview_skill_sync, skills::commands::diagnose_skills, skills::commands::save_skill_storage_settings, skills::commands::resync_skills_to_apps, skills::commands::get_skill_backups, skills::commands::restore_skill_backup, skills::commands::delete_skill_backup,
        ])
        .build(tauri::generate_context!())
        .expect("构建 SynaRoute 失败")
        .run(|app, event| {
            // 退出前把日志写线程的队列排空（P1-3）。
            //
            // 必须做：日志落盘改成单写者异步后，队列里可能还有尚未写盘的条目，而排障最需要的
            // 恰恰是退出/崩溃前那几条。`flush_logs` 内部带 3s 上限，磁盘僵死时也不会把退出挂住。
            if let tauri::RunEvent::Exit = event {
                let state = app.state::<AppState>();
                // 健康态若还是脏的（后台合并轮次未到就退出了），在这里补一次落盘。
                // 不做的话，本次运行攒下的熔断计数会丢，下次启动会立刻重打已知坏掉的 Key。
                state.store.flush_health_if_dirty();
                // 用量累计同理：定时轮次没到就退出的话，这一段的消耗会丢。
                // 用量是纯累加的历史值，丢了不会自愈（不像健康态能靠下次探测重建）。
                state.store.flush_usage_if_dirty();
                // 代理运行态快照：这是「下次启动恢复上次启用状态」的主要写入点 ——
                // 周期性快照最多滞后 USAGE_FLUSH_INTERVAL_SECS，而用户「启动代理后立刻退出」
                // 是很常见的操作，只靠周期性会漏掉。放在这里，正常退出必定记准。
                //
                // ⚠️ 顺序铁律：**先快照、再 stop_all**。快照读的是 `proxy.is_running(..)`，
                // 一旦先停，读到的就是空集，FR-029 下次启动啥都不恢复 —— 优雅关闭反而把
                // 「记住上次状态」这个功能弄坏了。
                service::snapshot_running_proxies(&state.store, &state.proxy);

                // 置「正在退出」标志：此后后台线程每 60s 的周期性快照一律 no-op，
                // 免得它在下面 stop_all 清空运行集之后、进程真正退出之前触发一次、
                // 把刚写好的运行态覆盖成空（详见 service::SHUTTING_DOWN）。
                // 必须在 stop_all 之前、snapshot 之后。
                service::begin_shutdown();

                // 优雅停机：广播关闭信号让在途连接干净收尾，而非等进程被杀时 socket 直接 RST
                // （客户端会看到「连接被重置」）。proxy 与 MCP 都是本进程的 tokio 任务，
                // 进程结束时 OS 也会回收，但那是「硬拔」；这里主动停是为了：
                //   1. 在途请求/SSE 流走正常收尾路径，客户端拿到干净的连接结束；
                //   2. MCP stop() 顺带删掉 mcp-port 文件，不给下次启动留一个指向死端口的陈旧文件。
                // **不还原客户端配置**：那是 FR-029 的取舍，退出即还原会让下次启动多绕一圈重写，
                // 且中间有窗口期客户端指向死端口。下次启动会按上面的快照自动恢复。
                let stopped = state.proxy.stop_all();
                state.mcp.stop();
                if stopped > 0 {
                    tracing::info!("退出前已优雅停止 {stopped} 个分类的代理");
                }

                tauri::async_runtime::block_on(async { store::decision::native::shutdown().await; store::decision::laya_local::shutdown().await; }); state.store.flush_logs();
                let dropped = state.store.log_dropped_count();
                if dropped > 0 {
                    // 丢弃必须留痕：静默丢日志是本项目最忌讳的失效形态。
                    tracing::warn!("本次运行共丢弃 {dropped} 条日志（队列满 / 磁盘写入过慢）");
                }
            }
        });
}

/// 构建系统托盘（FR-022）
/// 托盘菜单的 Codex 模型项 id 前缀：`model::<对外模型名>`，空名（`model::`）= 跟随客户端透传。
const TRAY_MODEL_PREFIX: &str = "model::";

/// 托盘菜单的 Codex 推理强度项 id 前缀：`effort::<档位>`，空档（`effort::`）= 关（不注入、保持现状）。
/// 取值与应用内下拉同源：low/medium/high/xhigh，空串=关。
const TRAY_EFFORT_PREFIX: &str = "effort::";

/// Codex 推理强度托盘候选：(id 档位, 中文显示名)。空档=关，与 CategoryPage 下拉一致。
const TRAY_EFFORT_OPTIONS: &[(&str, &str)] = &[
    ("", "关"),
    ("low", "低"),
    ("medium", "中"),
    ("high", "高"),
    ("xhigh", "极高"),
];

/// 托盘「代理」子菜单项 id 前缀：`proxy::<分类>`。点击 = 切换该分类代理的启停。
/// FR-022 验收标准要求「从托盘可完成代理开关」。
const TRAY_PROXY_PREFIX: &str = "proxy::";

/// 托盘「主 Key」子菜单项 id 前缀：`primary::<分类>::<keyId>`。
/// 分类与 keyId 都要带上：keyId 全局唯一，但带分类可让处理端校验一致性
/// （`Store::set_primary_key` 对「id 存在但分类不符」会拒绝，见其测试）。
const TRAY_PRIMARY_PREFIX: &str = "primary::";

/// 构建托盘菜单：显示主窗口 +（可选）Codex 模型快切子菜单 + 退出。
/// 候选与 /v1/models、应用内下拉同源（discoverable_models 并集口径），当前选中项打勾。
/// 借鉴 cc-switch 托盘切换范式：右键托盘即可切 Codex 当前对外模型，免打开主窗口。
fn build_tray_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};

    let show = MenuItem::with_id(app, "show", "显示主窗口", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;

    let state = app.state::<AppState>();
    let settings = state.store.get_settings();

    let menu = Menu::new(app)?;
    menu.append(&show)?;

    // ---- 代理启停（FR-022 验收标准）----
    // 三分类各一项，勾选 = 正在运行。点击即切换，语义与界面按钮完全一致
    // （起→顺带写工具配置、停→顺带还原），实现见 TRAY_PROXY_PREFIX 的事件分支。
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    let proxy_menu = Submenu::new(app, "代理", true)?;
    for c in CategoryType::ALL {
        let running = state.proxy.is_running(c);
        // 标签带端口：用户一眼看到「在哪个端口上跑」，省去打开主窗口核对。
        let label = match state.proxy.port_of(c) {
            Some(p) if running => format!("{} · {p}", c.display_name()),
            _ => c.display_name().to_string(),
        };
        let item = CheckMenuItem::with_id(
            app,
            format!("{TRAY_PROXY_PREFIX}{}", c.as_str()),
            label,
            true,
            running,
            None::<&str>,
        )?;
        proxy_menu.append(&item)?;
    }
    menu.append(&proxy_menu)?;

    // ---- 主 Key 快切（FR-022 验收标准）----
    // 每个分类一个子菜单，列出该分类**启用**的 Key（按优先级），勾选当前主（优先级最小那条）。
    // 只列启用的：禁用 Key 设为主毫无意义（它不进候选池），列出来只会让人以为切了却不生效。
    let primary_menu = Submenu::new(app, "主 Key", true)?;
    let mut any_key = false;
    for c in CategoryType::ALL {
        let keys = state.store.enabled_keys_sorted(c);
        if keys.is_empty() {
            continue;
        }
        any_key = true;
        let sub = Submenu::new(app, c.display_name(), true)?;
        for (i, k) in keys.iter().enumerate() {
            let item = CheckMenuItem::with_id(
                app,
                format!("{TRAY_PRIMARY_PREFIX}{}::{}", c.as_str(), k.id),
                &k.name,
                true,
                i == 0, // enabled_keys_sorted 已按优先级升序，首个即当前主
                None::<&str>,
            )?;
            sub.append(&item)?;
        }
        primary_menu.append(&sub)?;
    }
    if !any_key {
        let empty = MenuItem::with_id(app, "noop", "（还没有启用的 Key）", false, None::<&str>)?;
        primary_menu.append(&empty)?;
    }
    menu.append(&primary_menu)?;

    // Codex 模型快切子菜单（开关开启时）：列出 Codex 启用 Key 可服务模型的并集，当前项打勾，
    // 末尾附「跟随客户端（透传）」。关闭开关则托盘只留显示/退出，不构建此段。
    if settings.tray_model_switch_enabled {
        // 候选与接入写盘、GET /v1/models 同源（并集口径，见 service::models_for_apply）：
        // 托盘若自己算一份，就会出现「托盘能选的模型接入时没写进去」。
        let models = service::models_for_apply(&state.store, CategoryType::Codex);
        let active = settings
            .active_models
            .get(&CategoryType::Codex)
            .cloned()
            .unwrap_or_default();

        menu.append(&PredefinedMenuItem::separator(app)?)?;
        let submenu = Submenu::new(app, "Codex 模型", true)?;
        if models.is_empty() {
            // 无候选：给一个禁用提示项，避免空子菜单让用户以为坏了。
            let empty = MenuItem::with_id(app, "noop", "（无可用模型，先加并启用 Key）", false, None::<&str>)?;
            submenu.append(&empty)?;
        } else {
            for m in &models {
                let item = CheckMenuItem::with_id(
                    app,
                    format!("{TRAY_MODEL_PREFIX}{m}"),
                    m,
                    true,
                    &active == m,
                    None::<&str>,
                )?;
                submenu.append(&item)?;
            }
            submenu.append(&PredefinedMenuItem::separator(app)?)?;
            // 跟随客户端（透传）：空名，选中即清除 active override，回到透传客户端原模型名。
            let follow = CheckMenuItem::with_id(
                app,
                TRAY_MODEL_PREFIX,
                "跟随客户端（透传）",
                true,
                active.is_empty(),
                None::<&str>,
            )?;
            submenu.append(&follow)?;
        }
        menu.append(&submenu)?;

        // Codex 推理强度快切子菜单：与模型快切同一开关，右键即切。
        // Codex 对自定义 provider 不下发 reasoning.effort，故此处配默认强度、转发时注入。
        // 当前项打勾（active_efforts["codex"]，空=关）。切换复用 set_active_effort，每请求实时重读、免重启。
        let active_effort = settings
            .active_efforts
            .get(&CategoryType::Codex)
            .cloned()
            .unwrap_or_default();
        let effort_submenu = Submenu::new(app, "Codex 推理强度", true)?;
        for (id, label) in TRAY_EFFORT_OPTIONS {
            let item = CheckMenuItem::with_id(
                app,
                format!("{TRAY_EFFORT_PREFIX}{id}"),
                label,
                true,
                active_effort.as_str() == *id,
                None::<&str>,
            )?;
            effort_submenu.append(&item)?;
        }
        menu.append(&effort_submenu)?;
    }

    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&quit)?;
    Ok(menu)
}

/// 按「是否有任一分类的代理在运行」给托盘换图标（FR-022：托盘图标反映代理运行状态）。
///
/// 判据是**任一**在跑而非全部：托盘只有一个图标，而三个分类各自独立启停。用户关心的是
/// 「SynaRoute 现在有没有在转发」，细分状态由菜单里各分类的勾选表达。
fn apply_tray_icon(app: &tauri::AppHandle, tray: &tauri::tray::TrayIcon) {
    // ---- macOS：图标恒定，状态交给 tooltip ----
    //
    // 菜单栏图标应当是 template（单色）：系统只读 alpha 通道、自己按深浅色模式填色
    // （浅色填黑、深色填白）。彩色图标在深色模式下会显得突兀，且与系统其它图标格调不一。
    //
    // 但 template 化与「彩色=运行 / 灰度=停止」这套状态表达**互斥** —— 颜色和透明度
    // 都被系统接管，`desaturate_rgba_in_place` 派生出的灰度版在 mac 上和原图渲染结果
    // 完全一致，两态无从分辨。故 mac 上状态改由 tooltip 承载（见 `tray_tooltip`），
    // 图标不随状态变。
    //
    // Windows 保持原有两态图标：任务栏通知区没有 template 概念，彩色/灰度是那边的惯例。
    #[cfg(target_os = "macos")]
    {
        let _ = tray.set_icon_as_template(true);
        if let Some(icon) = app.default_window_icon().cloned() {
            let _ = tray.set_icon(Some(icon));
        }
        return;
    }

    #[cfg(not(target_os = "macos"))]
    {
        let state = app.state::<AppState>();
        let any_running = CategoryType::ALL.iter().any(|c| state.proxy.is_running(*c));
        let icon = if any_running {
            app.default_window_icon().cloned()
        } else {
            tray_icon::stopped_tray_icon(app).or_else(|| app.default_window_icon().cloned())
        };
        if let Some(icon) = icon {
            let _ = tray.set_icon(Some(icon));
        }
    }
}

/// 触发时机：托盘内切换模型后、主窗口改动 Key 模型列表后（前端调 rebuild_tray_menu 命令）。
/// `pub(crate)` 是因为 `store::key_order::reorder_key` 也要调它（重排可能让主 Key 易主）。
pub(crate) fn rebuild_tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    if let Some(tray) = app.tray_by_id("main") {
        let menu = build_tray_menu(app)?;
        tray.set_menu(Some(menu))?;
        let _ = tray.set_tooltip(Some(tray_icon::tray_tooltip(app)));
        apply_tray_icon(app, &tray);
    }
    Ok(())
}

fn build_tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    use tauri::tray::{TrayIconBuilder, TrayIconEvent};

    let menu = build_tray_menu(app)?;

    // 初始图标先用打包图标占位，`build` 之后立刻按当前代理状态改写（见下面的 apply_tray_icon）。
    // TrayIconBuilder 这一步无法先读状态再选：`stopped_tray_icon` 要 AppHandle，而拿到
    // TrayIcon 才好统一走同一条设置路径，避免「初始图标」与「重建后图标」两套判断逻辑分叉。
    let initial_icon = app
        .default_window_icon()
        .cloned()
        .expect("缺少默认窗口图标");

    let tray = TrayIconBuilder::with_id("main")
        .icon(initial_icon)
        .menu(&menu)
        .tooltip(tray_icon::tray_tooltip(app))
        .on_menu_event(|app, event| {
            let id = event.id.as_ref();
            match id {
                "show" => show_main_window(app),
                "quit" => app.exit(0),
                _ if id.starts_with(TRAY_PROXY_PREFIX) => {
                    handle_tray_proxy_toggle(app, id);
                }
                _ if id.starts_with(TRAY_PRIMARY_PREFIX) => {
                    handle_tray_set_primary(app, id);
                }
                _ if id.starts_with(TRAY_MODEL_PREFIX) => {
                    // model::<名> → 切 Codex 当前对外模型（空名=跟随客户端透传）。
                    // 走 codex::select_model：它同时写 config.toml 的 `model`，否则模型目录
                    // 上线后 `model_choice::pick` 会尊重 Codex 发来的名字 → 托盘点了没反应。
                    let model = id.strip_prefix(TRAY_MODEL_PREFIX).unwrap_or("");
                    let state = app.state::<AppState>();
                    let cat = CategoryType::Codex;
                    if let Err(e) = crate::tools::codex::select_model(&state.store, cat, model) {
                        let msg = format!("托盘切换模型失败: {e}");
                        state.store.append_event(cat, "error", None, &msg);
                        return;
                    }
                    let shown = if model.is_empty() { "跟随客户端（透传）" } else { model };
                    state.store.append_event(
                        CategoryType::Codex,
                        "config",
                        None,
                        &format!("托盘切换 Codex 模型 → {shown}（新会话生效）"),
                    );
                    // 重建菜单以刷新勾选与 tooltip。
                    let _ = rebuild_tray(app);
                }
                _ if id.starts_with(TRAY_EFFORT_PREFIX) => {
                    // effort::<档位> → 切 Codex 默认推理强度（空档=关，不注入）。
                    // 复用 set_active_effort：每请求实时重读，切换即时生效、免重启 Codex。
                    let effort = id.strip_prefix(TRAY_EFFORT_PREFIX).unwrap_or("");
                    let state = app.state::<AppState>();
                    if let Err(e) = state.store.set_active_effort(CategoryType::Codex, effort) {
                        state.store.append_event(
                            CategoryType::Codex,
                            "error",
                            None,
                            &format!("托盘切换推理强度失败: {e}"),
                        );
                        return;
                    }
                    let shown = TRAY_EFFORT_OPTIONS
                        .iter()
                        .find(|(v, _)| *v == effort)
                        .map(|(_, l)| *l)
                        .unwrap_or(effort);
                    state.store.append_event(
                        CategoryType::Codex,
                        "config",
                        None,
                        &format!("托盘切换 Codex 推理强度 → {shown}（即时生效）"),
                    );
                    let _ = rebuild_tray(app);
                }
                _ => {}
            }
        })
        // 左键单击托盘图标 = 显示/聚焦主窗口（Windows 常见交互）
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: tauri::tray::MouseButton::Left,
                button_state: tauri::tray::MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)?;
    // 启动时通常没有代理在跑 → 这一步把图标改成灰度态。
    // 少了它，应用刚起来图标是彩色的（像在跑），要等用户第一次操作触发 rebuild_tray 才纠正。
    apply_tray_icon(app, &tray);
    Ok(())
}

/// 显示并聚焦主窗口（从托盘恢复）
pub(crate) fn show_main_window(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// Tauri 命令：显示主窗口（托盘菜单等入口调用）
#[tauri::command]
fn show_main_window_cmd(app: tauri::AppHandle) {
    show_main_window(&app);
}

/// 解析 `proxy::<分类>` / `primary::<分类>::<keyId>` 里的分类段。
/// 认不出的分类返回 None——菜单 id 由我们自己生成，认不出说明代码不一致，宁可无动作。
fn parse_tray_category(rest: &str) -> Option<CategoryType> {
    CategoryType::from_str(rest)
}

/// 托盘「代理」项被点击：切换该分类代理的启停。
///
/// **语义必须与界面按钮一致**，否则会造出「托盘说在跑、客户端却没走代理」的错觉：
/// - 启动 = [`service::apply_tool_config`]（起代理 **并** 写客户端配置），等价于前端 `startProxy`
/// - 停止 = `proxy.stop` + `tools::restore`（还原客户端配置），等价于前端 `stopProxy`
///
/// 全程 best-effort 记事件：托盘操作没有可回显的 UI，出错只能落运行日志，
/// 否则用户点了没反应又不知道为什么。
fn handle_tray_proxy_toggle(app: &tauri::AppHandle, id: &str) {
    let Some(rest) = id.strip_prefix(TRAY_PROXY_PREFIX) else { return };
    let Some(category) = parse_tray_category(rest) else { return };

    let state = app.state::<AppState>();
    let store = state.store.clone();
    let proxy = state.proxy.clone();
    let mcp = state.mcp.clone();
    let app = app.clone();

    tauri::async_runtime::spawn(async move {
        if let Err(error) = service::proxy_access::toggle(&store, &proxy, &mcp, category).await {
            store.append_event(category, "error", None, &format!("托盘切换代理失败: {error}"));
        }
        // 无论成败都刷托盘：失败时状态没变，刷一次能让勾选与真实状态对齐（不留假勾）。
        let _ = rebuild_tray(&app);
    });
}

/// 托盘「主 Key」项被点击：设为该分类的主（优先级 0）**并同步客户端配置**（同界面那条）。
///
/// id 形如 `primary::<分类>::<keyId>`。keyId 本身可能含 `::`（UUID 不会，但不做无据假设），
/// 故按**首个** `::` 切分，右侧整体当 keyId。
fn handle_tray_set_primary(app: &tauri::AppHandle, id: &str) {
    let Some(rest) = id.strip_prefix(TRAY_PRIMARY_PREFIX) else { return };
    let Some((cat_str, key_id)) = rest.split_once("::") else { return };
    let Some(category) = parse_tray_category(cat_str) else { return };

    let app = app.clone();
    let key_id = key_id.to_owned();
    tauri::async_runtime::spawn(async move {
        let state = app.state::<AppState>();
        let changed = service::set_primary_key(&state.store, category, &key_id, service::PrimarySource::Tray);
        match client_resync::sync_after(&state, changed).await {
            Ok(true) => { let _ = rebuild_tray(&app); }
            Ok(false) => {}
            Err(error) => state.store.append_event(category, "error", None, &format!("托盘设为主 Key 失败: {error}")),
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    pub(crate) fn temp_root() -> std::path::PathBuf {
        let root = std::env::temp_dir();
        #[cfg(unix)]
        let root = root.canonicalize().expect("resolve the system temporary directory");
        root
    }

    pub(crate) fn tempdir() -> tempfile::TempDir {
        tempfile::tempdir_in(temp_root()).expect("create an isolated test directory")
    }

    /// 🔴 改 Key 的命令必须经 [`resync`] 收尾 —— 它是唯一会顺带重建托盘的路径。
    ///
    /// 2026-09-19 用户实报：新启用一条 Key，托盘「主 Key」下那个分类仍不显示。根因是
    /// `upsert_key`/`toggle_key`/`delete_key` 当时只过 `sync_after`、不碰托盘，而托盘菜单
    /// 一次性构建、不重建就停在旧状态。这条钉住五个改 Key 的命令都走 `resync`，漏一个的
    /// 失效方向是静默的（界面改了、托盘不认）。
    ///
    /// 源码级判据：读本文件、只看生产段（`mod tests` 之前，否则下面的字面量会自我满足）。
    #[test]
    fn key_mutations_rebuild_the_tray_via_resync() {
        let src = include_str!("lib.rs");
        let prod = &src[..src.find("mod tests {").expect("应有测试模块作切点")];
        for cmd in [
            "fn upsert_key(",
            "fn delete_key(",
            "fn toggle_key(",
            "fn set_primary_key(",
            "fn move_key(",
        ] {
            let at = prod.find(cmd).unwrap_or_else(|| panic!("找不到命令 {cmd}"));
            let rest = &prod[at..];
            // 函数体到下一个命令为止（CRLF 无关：不含换行的锚点）。
            let end = rest[1..]
                .find("#[tauri::command]")
                .map(|i| i + 1)
                .unwrap_or(rest.len());
            assert!(
                rest[..end].contains("resync("),
                "{cmd} 必须经 resync 收尾，否则改 Key 后托盘「主 Key」子菜单不刷新"
            );
        }
        // resync 自己必须真的重建托盘，否则上面的判据空转。
        let r = prod.find("fn resync<").expect("resync 应存在");
        assert!(
            prod[r..].contains("rebuild_tray("),
            "resync 必须调用 rebuild_tray，否则它只是换名的 sync_after"
        );
    }

    /// 「随系统启动」的判据必须是启动参数，**不能**是 `auto_start` 配置。
    ///
    /// 需求 FR-025 要求自启动时最小化到托盘。若用配置判定，用户手动双击时也会命中，
    /// 窗口被藏起来 → 用户以为程序没启动、反复双击。
    #[test]
    fn autostart_launch_is_detected_by_flag_not_by_config() {
        assert!(launched_by_autostart(["synaroute.exe", AUTOSTART_FLAG]));
        assert!(
            launched_by_autostart(["synaroute.exe", "--other", AUTOSTART_FLAG]),
            "参数位置不固定，需遍历全部"
        );
        // 手动双击：无该参数 → 必须正常显示窗口。
        assert!(!launched_by_autostart(["synaroute.exe"]));
        // 相近但不相等的参数不得误命中。
        assert!(!launched_by_autostart(["synaroute.exe", "--autostart=1"]));
        assert!(!launched_by_autostart(["synaroute.exe", "autostart"]));
        // 与 MCP stdio 模式的参数互不干扰（那条路径根本不进 Tauri setup）。
        assert!(!launched_by_autostart(["synaroute.exe", "--mcp-stdio"]));
        // 卸载清理模式同样不得被误判成自启动（它连 Tauri 都不启动）。
        assert!(!launched_by_autostart([
            "synaroute.exe",
            UNINSTALL_CLEANUP_FLAG
        ]));
    }

    /// 三个 headless 参数必须互不重叠。
    ///
    /// 钉这条的原因：`run()` 里三个早退分支都用 `args().any(|a| a == FLAG)` 顺序判定，
    /// 一旦某个参数是另一个的前缀/子串并被改成 `starts_with` 之类的宽松匹配，就会串台 ——
    /// 最坏情况是卸载清理误命中普通启动，把用户**正在使用**的客户端配置还原掉
    /// （客户端立刻断连），且不报任何错。
    #[test]
    fn headless_flags_are_mutually_exclusive() {
        let flags = [AUTOSTART_FLAG, UNINSTALL_CLEANUP_FLAG, "--mcp-stdio"];
        for (i, a) in flags.iter().enumerate() {
            for (j, b) in flags.iter().enumerate() {
                if i != j {
                    assert_ne!(a, b, "参数重名");
                    assert!(
                        !a.starts_with(b) && !b.starts_with(a),
                        "{a} 与 {b} 存在前缀关系，宽松匹配下会串台"
                    );
                }
            }
        }
        // 卸载清理的判据与自启动一样必须是「完全相等」，不接受变体。
        // `contains` 与生产侧 `args().any(|a| a == FLAG)` 同为**完全相等**判定；
        // 本测试断言的正是这个「不接受前缀/变体」的语义。
        let is_cleanup = |args: &[&str]| args.contains(&UNINSTALL_CLEANUP_FLAG);
        assert!(is_cleanup(&["synaroute.exe", UNINSTALL_CLEANUP_FLAG]));
        assert!(is_cleanup(&["synaroute.exe", "--other", UNINSTALL_CLEANUP_FLAG]));
        // 普通双击启动绝不能触发还原 —— 这是本测试最重要的一条。
        assert!(!is_cleanup(&["synaroute.exe"]));
        assert!(!is_cleanup(&["synaroute.exe", "--uninstall"]));
        assert!(!is_cleanup(&["synaroute.exe", "--uninstall-cleanup=1"]));
        assert!(!is_cleanup(&["synaroute.exe", AUTOSTART_FLAG]));
    }

    /// 托盘菜单 id 的往返：生成端与解析端必须完全对称，否则点了没反应（走 `_ => {}` 静默丢弃）。
    #[test]
    fn tray_proxy_menu_ids_round_trip_for_every_category() {
        for c in CategoryType::ALL {
            let id = format!("{TRAY_PROXY_PREFIX}{}", c.as_str());
            assert!(id.starts_with(TRAY_PROXY_PREFIX), "生成的 id 必须带前缀: {id}");
            let rest = id.strip_prefix(TRAY_PROXY_PREFIX).unwrap();
            assert_eq!(parse_tray_category(rest), Some(c), "解析必须还原出同一分类: {id}");
        }
        // 认不出的分类必须返回 None（宁可无动作，也不要默认成某个分类去动错代理）。
        assert_eq!(parse_tray_category("gemini"), None);
        assert_eq!(parse_tray_category(""), None);
    }

    /// 主 Key 菜单 id 形如 `primary::<分类>::<keyId>`，按**首个** `::` 切分。
    /// 若按最后一个切分，含 `::` 的 keyId 会被截断成错误的 id。
    #[test]
    fn tray_primary_menu_ids_split_on_first_separator() {
        for c in CategoryType::ALL {
            let id = format!("{TRAY_PRIMARY_PREFIX}{}::key-abc", c.as_str());
            let rest = id.strip_prefix(TRAY_PRIMARY_PREFIX).unwrap();
            let (cat, key_id) = rest.split_once("::").expect("必须能切出两段");
            assert_eq!(parse_tray_category(cat), Some(c));
            assert_eq!(key_id, "key-abc");
        }
        // keyId 里含 `::` 时，右侧必须整体保留（不能只取最后一段）。
        let id = format!("{TRAY_PRIMARY_PREFIX}codex::odd::key::id");
        let rest = id.strip_prefix(TRAY_PRIMARY_PREFIX).unwrap();
        let (cat, key_id) = rest.split_once("::").unwrap();
        assert_eq!(parse_tray_category(cat), Some(CategoryType::Codex));
        assert_eq!(key_id, "odd::key::id", "keyId 内部的分隔符必须原样保留");
    }

    /// 三类托盘前缀不得互相成为前缀，否则事件分支的 `starts_with` 匹配顺序会决定行为
    /// （例如 `proxy::` 若是 `primary::` 的前缀，点主 Key 会被当成切代理）。
    #[test]
    fn tray_prefixes_are_mutually_non_overlapping() {
        let all = [
            TRAY_MODEL_PREFIX,
            TRAY_EFFORT_PREFIX,
            TRAY_PROXY_PREFIX,
            TRAY_PRIMARY_PREFIX,
        ];
        for (i, a) in all.iter().enumerate() {
            for (j, b) in all.iter().enumerate() {
                if i == j {
                    continue;
                }
                assert!(
                    !a.starts_with(b),
                    "前缀 {a:?} 不能以 {b:?} 开头（会导致事件分支串台）"
                );
            }
        }
    }

}
