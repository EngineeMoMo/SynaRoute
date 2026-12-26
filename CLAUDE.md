# SynaRoute 项目须知

Tauri 2 桌面应用（Rust 后端 `src-tauri/` + React/TS 前端）。代理路由 AI API 请求，含故障转移、模型映射、协议转换、加密密钥存储、健康检查。

**涉及官网 `site/`、路由或部署时，先读本文「官网搜索索引硬规则」和 [site/README.md 的 SEO 章节](site/README.md#seo--预渲染--sitemap收到-google站点地图-404先读这一节)。** 根网址 `/` 必须单独检查，不能只验 sitemap 中的语言页。

## ⏸️ 2026-12-26 起暂停维护

先读 [docs/14 最前面一节「暂停维护：从这里接手」](docs/14-交接与待办清单.md)：停在哪里、待办的先后、哪些东西会过时、回来第一天做什么，都在那里。本文下面写的「当前状态」是更早的记录。

## 🔴 换机/接手先读这一篇

**[docs/14-交接与待办清单.md](docs/14-交接与待办清单.md)** —— 2026-07-31 换机交接。里面有：

> ✅ **当前状态（2026-09-15）：A7/A8 的代码项已全部处理完**，权威状态表在
> [docs/08 A7/A8](docs/08-代码审计报告.md) 的状态列（A7-1~A7-7 + A8-6 逐条带落点与判据）。
> 同轮修掉用户实报的三条：并行工具调用的 `tool_result` 邻接、顶层 union 的工具 schema、
> 内部派生会话被改 provider。⚠️ **A7-7 只做了零风险那半** —— 借用序列化那半刻意不做
> （`inject_anthropic_cache` 要 `&mut Value` 原地改树，改错的失效方向是**静默**的：
> 缓存不命中只表现为账单变贵）。
> 🔴 **代码侧无待办 ≠ 可以发版**：真机验证 C-16~**C-40** 的唯一清单在
> [docs/14 §21.2](docs/14-交接与待办清单.md)，别把两者混为一谈；本轮那三条是 **C-40**。
> 坐标全部在 [docs/14 §21.2](docs/14-交接与待办清单.md)，**那是唯一一处**（每条都带
> 「怎么判 / 若为否说明什么坏了」，**别在别处另抄一份清单**）。按批：
> **C-16~C-18** Codex 模型目录 · **C-19~C-22** 流式静默超时 / 思考签名整流 /「允许大脑聚合
> 使用」/ MCP stdio 日志 · **C-23** 余额闸门 · **C-24** Codex 走 Responses（⚠️ 验的时候要让
> Key **带着** temperature —— 清空它是当初用来*确认成因*的绕法，不是修复本身）·
> **C-25** 同路径重复 `file:` 块 · **C-26~C-27** 排队计入预算 / 手动同步到别的 provider 后还原 ·
> **C-28~C-32** 大脑聚合加固 · **C-33~C-34**（09-09 新增）用量近实时 + 零用量新 Key /
> Key 拖放排序 · **C-35~C-36**（09-09 **补录**）Codex 六档 / nonce 围栏后的答案质量 ·
> **C-37**（09-09 新增）定时检查更新 —— ⚠️ 那条的第③维（**关窗到托盘后仍在跑**）是这个功能
> 存在的全部理由，只验前两维等于没验 · **C-38**（09-09 新增）fork 会话导出的 Markdown 完整
> 且可读 —— ⚠️ 第③维（顺序没跳跃/没重复）**只能靠通读**，那种错看起来完全正常 ·
> **C-39**（09-10 新增，09-11 扩展）会话页滚动/表头 + Desktop 内部索引清理：
> 预置旧 guardian catalog 行后同步一次必须消失，明确 user/fork 保留，rollout/threads/正文不删，
> 第二次同步真 no-op。⚠️ 表头行为仍没有机械判据（计算值报 sticky 也可能是空操作）。
>
> 🔴 **编号曾撞车（2026-09-08 修）**：大脑聚合那批原先也占 C-19~C-23，与 08-30 那批完全
> 重号；本段旧版写「C-19~C-23 是大脑聚合加固那轮」，**等于把 08-30 那 5 条整批抹掉了**。
> 大脑聚合已让位成 C-28~C-32（先占的保留）。照旧版去验会验完 5 条以为收工。
>
> 🔴 **同类的第二种成因（2026-09-09 修）**：C-35/C-36 此前分别只写在 docs/14 §27.4 与 §26.5，
> **从没进过 §21.2** —— 后果与重号完全一样（照清单验完就以为收工）。
> **写完一轮的「仍未真机验证」，最后一步是去 §21.2 给它编号。**
>
> ✅ **已发版 v0.1.63（2026-09-13）**：`64389a5` 已推 master、tag `v0.1.63` 已推，正式 Release id `387953497` 已 publish，17 个资产、`latest.json` = 0.1.63、11 个平台条目都有签名。重复创建的旧 draft Release `387948845` 已删除；release workflow 已加同 tag 防重复创建。
> <br>✅ **本轮已提交**：定时检查更新 + 打开导出目录 + 导出拼完整历史（17 文件，
> 不含 4 个 `scripts/tmp-*` 探针）。工作区只剩那 4 个探针。
>
> 📌 基线（2026-09-15 实测，接手请自己重跑）：`cargo test --lib` **1286 / 0 failed / 8 ignored**、
> `npm test` **229 / 31 文件**、clippy 零警告、`cargo check --lib` 干净、`tsc --noEmit` 干净、
> `npm run gates` 全绿、`npm run build` 全绿。

- **已修完（换机后）**：重复接入冲掉「接入前备份」（P0 数据丢失级）、短路窗口测试串台 + 重启代理不解除窗口、
  桌面端还原非原子、429 `Retry-After` 不透传、全失败返 502 应为 529、
  **桌面端模型名硬过滤**（对外名不合规会导致模型选择器为空 + `ModelsNotDiscoveredError`，
  已在保存 Key 时拦截；注意 `claude-synaroute-` 前缀对桌面端**无效**，详见文档第九节）。
  当前基线 `cargo test --lib` **311 passed / 0 failed，连跑 5 次全绿**
- **审查已补完**：docs/14 第五节原「未系统覆盖」的 5 个区域全部查完，无缺陷级问题；
  顺手加固 2 处（`parse_and_apply` 加 canonicalize 防线堵符号链接逃逸、
  `save_brain`/`save_settings` 改走带回滚的 `mutate_and_persist`）
  <br>⚠️ **勘误（2026-08-03 评审实测）**：当时未清点其余写路径，`store.rs` 仍有 **12 处**裸
  `self.persist()`（落盘失败即「内存领先磁盘」，该方向永不自愈）。清单与优先级见
  docs/14 第六节勘误框与 docs/15 P1-2。`update_health` 是刻意例外，勿统一。
  <br>✅ **已闭环（2026-08-22 复核）**：现存裸 `self.persist()` 只剩 **3 处**，且都不是问题 ——
  两处在 `mutate_and_persist` / 带回滚的那个变体**内部**（就是那个唯一落盘点本身），
  一处是 `flush_health_if_dirty`（文档里写明的刻意例外）。上面那句「12 处」勿再当待办。
- **P2 九条已处理完**（见 docs/14 第四节结论表）：`supports1m` 改按 contextWindow 判定、
  cc-switch 接管检测 + UI 常驻警告、加 `anthropicFamilyTier`/`isFamilyDefault`；
  `disableDeploymentModeChooser` 保持对齐 cc-switch，`headers_json` 死字段暂留
- **FR-025 开机自启动已接线**（见 docs/14 第十节）：原是个**静默失效的开关**——字段存在、
  UI 能点、值落盘，后端却从无代码注册自启动项。已接 `tauri-plugin-autostart`，含启动时状态对账
  （老用户开关开着但系统里没项）与「仅 `--autostart` 参数才最小化到托盘」。
  当前基线 **312 passed / 0 failed，连跑 5 次全绿**
- **FR-021 配置导入/导出已实现**（原是设置页两个 `disabled` 按钮）：新增 `crypto.rs`
  （Argon2id + AES-GCM 口令信封）+ `portable.rs`（导出/sha256 校验/Merge 与 Replace 两种导入）。
  关键判据：密钥不能照搬 DPAPI 密文（绑账户、换机解不出），故含密钥导出走**用户口令**重新加密；
  端口/日志目录/MCP 注册态属本机运行态不随导出走
- **FR-022 托盘补齐**：图标按代理运行状态灰度化派生（从运行时图标现场派生，换图标自动跟随）、
  「代理」子菜单三分类启停（**语义与界面按钮一致**：起=顺带写工具配置、停=顺带还原，
  否则会出现「托盘说已启动、客户端没走代理」）、「主 Key」子菜单快切。
  重排规则收归后端 `Store::set_primary_key` 做单一事实来源，前端改调它（原先前端自己算，
  托盘再写一份必然漂移）
- **主口令增强模式已实现**（FR-018 可选增强，原是 `disabled` 开关 + 零使用点字段）：
  **模式的事实来源是 `secrets.enc` 里有无 `master` 头部**，`settings.master_password_enabled`
  只是 UI 镜像（启动时以库为准对账，且 `save_settings` 不许前端覆盖它——否则自造
  「配置说开着、库里没头部」的死局）。`crypto.rs` 另加长驻密钥 API（解锁派生一次、
  各条只做 AES-GCM，因为转发每次取密钥都要解）+ 校验串（空库也能判口令对错）。
  三个迁移操作都是「先整库解密成功 → 备份 → 写盘 → 失败回滚内存」。
  **锁定态四处刻意行为**：`get` 返 Err 不返 `Ok(None)`、`set` 拒写不回退 DPAPI、
  跳过 `has_secret` 对账、跳过健康探测
  当前基线 **368 passed / 0 failed，连跑 5 次全绿**；`--test-threads=1` 全量也全绿。
- **第二轮审查已完成（2026-08-01）**：五路并行审查 + 自审 lib.rs/tools/store，修出
  **P0 一条：切主题/语言会把刚关掉的开机自启动重新装回系统**（`store.settings` 是挂载时的旧快照，
  而后端只对 `mcp_*`/`active_*`/`proxy_ports` 有「保留后端值」防线，`auto_start` 没有 →
  已改为落盘前先拉磁盘权威值，见 `store.ts persistOneSetting`）；
  P1 一条：`aggregate.rs` 路径遏制有两条绕过（多一级路径穿透链接目录 / 目标本身是符号链接）；
  P2 两条：`Retry-After` 取最大值让一个撞配额的 Key 拖垮整池（改取最小值）、硬错误（401 等）
  被包装成 529「过载请重试」（改按状态码分流，4xx 原样回、不武装短路窗口）；
  P3 两条 + 前端一致性 5 条。**注意 `all_failed_gate_remaining` 里的 `.max()` 是对的**，
  与上面那条不矛盾（它比较同一结论的两个下限，都是「不早于」）
- **效率整治（2026-08-01）**：`list_all_events` 原先每 2s 返回 500 条**含 trace 正文**
  （满载 19 MB → 572 MB/min），已改为列表只带 `hasTrace`、展开时按 id 单取，**降 99.5%**；
  转发热路径去掉「开关关着也 pretty-print 整个请求体」与「每请求克隆整份 AppSettings 3~4 次」；
  LogsPage 5 趟遍历合成 1 趟
  <br>⚠️ **勘误（2026-08-03 评审实测）**：pretty-print 那条**只修了 `downstream_body`**
  （`proxy.rs:457`）；`forward_to_key`（`:1384`）与 `try_stream_to_key`（`:1249`）仍无条件
  `to_string_pretty`，`:749`/`:774` 还无条件全量复制响应体。默认关日志时每请求白做
  ≈0.6~1 MB 分配。另 `list_all_events` 降的是**过 IPC 的字节数**，服务端 `store.rs:344`
  的 `..e.clone()` 仍在深拷贝 trace 正文后丢弃。见 docs/15 P1-5 / P1-6。
  <br>✅ **已闭环（2026-08-22 复核，逐处看过代码）**：`proxy.rs` 生产路径上的
  **全部 4 处** `to_string_pretty` 都在 `if req_log` 里（含本轮新加的
  `StreamAttempt::HttpError.request_body`），注释也写了「三处同进同退」；
  `strip_trace` 已改为逐字段构造，函数上方明确写着「绝不能用 `..e.clone()`」并给了
  19 MB/轮 的账。上面那段勘误勿再当待办。
- **v0.1.6 已 bump 并出包**：三处版本号一致，`SynaRoute_0.1.6_x64-setup.exe`（5.99 MB）+
  exe（23.9 MB）已产出，chunk 嵌入判据各 = 1、与源产物 sha256 一致，已复制到 `F:\SynaRoute\`
  （旧 exe 已备份）。**仍未验证：NSIS 安装器能否装成**（历史上静默安装卡死过两次，
  此前部署都是绕过安装器直接覆盖 exe；F 盘现在放的也是直接覆盖的）
  当前基线 **383 passed / 0 failed，连跑 3 次全绿**
- 🔴 **更新签名私钥曾泄露（2026-08-14 `29b9257`，08-23 发现，08-27 处置完毕）**：
  完整定性、**三把钥两次换钥的台账**、已补的机械判据、以及**四项决策**都在
  [docs/14 第二十节](docs/14-交接与待办清单.md)。三句最要紧的：
  **泄露的不是现役钥**（现役 `7A46ECB8087DE26F` 干净，**未泄露就不要换**）；
  **删掉文件不等于修好了**（门只扫工作区，不扫 git 历史与 fork）；
  **git 历史刻意不清洗** —— 有 **5 个 fork**，fork 网络保留原始 objects，
  重写之后那把钥仍可从 fork 取到，安全收益≈0 而 333 个 hash 全变是确定代价。
  <br>`secrets/synaroute.key.gpg` 已删除，`secrets/README.md` 随之改写成
  「本目录不放任何凭据文件」—— **不要重新生成一份放回来**。
- **仍未做**：真机验证清单（docs/14 第八节 15 条 + **第八之二节 20 条**）、提交与发 Release
  <br>🔴 **八之二是 2026-08-28 那轮改动的专项验证**，与第八节那 15 条性质不同：
  后者是攒了一个月的待验积压，前者是「这一轮动了什么就验什么」。
  `982c6bf` 碰了**两条命门路径** —— 代理监听绑定（改双栈，判错则本机三端集体 401）
  与令牌取用链（设置页现在是完整令牌的**唯一**出口，日志里只剩指纹）。
  这两处的单测再多也证明不了真实客户端仍然能连，**发版前必须真机走一遍**。
- **大脑聚合多模态 + 工具调用已实现**（2026-08-01，FR-026 / FR-027，详见 docs/14 第一节末专节）：
  参与者可用一组**只读**工具（`read_file`/`grep`/`list_dir`/`codegraph_query`）按需检索，
  开关默认**关**（每轮重发完整历史，额度消耗显著更高）；MCP `images` 参数支持传图
  （相对 cwd、≤4 张、单张 ≤5MB、png/jpg/gif/webp）。
  **三道路径防线恒定生效**：拒 `..`/绝对路径 → canonicalize 后须仍在工作目录内 →
  凭据类文件一律拒读（按「模型给的名字」与「解析链接后的真实落点」**各判一次**，两次都不能省）。
  每条防线都做过故障注入验证（去掉后测试必须变红）。当前基线 **433 passed / 0 failed**
  <br>📌 **基线口径（2026-09-02 实测）**：上面各条历史行里的
  311/312/368/383/433/506/719/760/806/911/941/953/986 都是**当时**的数字，勿当现值。
  当前实测 `cargo test --lib` = **1080 passed / 0 failed / 6 ignored**（连跑 3 次全绿），
  `npm test` **176 passed / 24 文件**，`cargo clippy --lib --all-targets -- -D warnings` 零警告，
  `tsc --noEmit` 干净，`npm run gates` 全绿、**零棘轮抬高**（`convert.rs` 1684→**1668**）。
  接手时请自己跑一遍取当前值，不要引用本文档里的历史数字当基线。
  <br>⚠️ 观察中的一次偶发：`upstream_retry_after_is_propagated_downstream` 在 2026-08-23
  的一次全量跑里红过一次，此后连跑 9 次未复现，单独跑也稳定绿。尚未定性
  （疑似并发下的端口/时序），若再出现请按「测并发缺陷的用例必须并发地写」那条思路查。
- **docs/15 第二三批已实施完 + 第二轮对抗式审查已闭环（2026-08-04）**：详见
  [docs/15 第七节及「七之二」](docs/15-架构评审报告.md)。本轮修掉一条 **P1 数据丢失**
  （Replace 导入删旧密钥却只备份 config.json → 用户回滚配置后密钥永久没了）与两条
  **切分类串台**（在途 IPC 结果写进新分类页，其中桌面端那条因轮询已停表而**永不自愈**）。
  <br>⚠️ **新记一类静默失效**：Tailwind 透明度修饰符只认标度内的值（3.4 是 5 的倍数），
  写 `bg-warning/8` 不报错、**直接一条 CSS 都不生成**。全仓 20 处这么写（含 `Badge`
  除 neutral 外的全部彩色变体），一直是「有边框有字色、独独没底色」而无人发现。
  已在 `tailwind.config.js` 补进 8 / 12 两档（不是把类名改成 /10，要保住设计稿原值）。
  判据：`npm run build` 后 `dist/assets/*.css` 里能搜到 `.bg-warning\/8`。
  <br>🔴 **勘误（2026-08-30 复核）**：这里原先写「**刻意未做**（别当遗漏）：P2-1 `upstream/`
  目录化、P2-7 `service.rs` 抽出、P2-8 `CategoryType` 查表化、`AppSettings` 拆
  `UserPrefs`/`RuntimeState`」—— 那句写于 08-04，而 **docs/15 第三批已在 08-06 把四项全部补做**
  （标题原文「含原先『刻意不做』的四项」）。逐条代码取证：`src-tauri/src/upstream/` 是目录、
  18 个文件（`upstream.rs` 单文件已不存在）；`service.rs` 在（棘轮冻 1443）；
  `model.rs:34` 有 `CategoryMeta` + `:97` 的 `meta()` 唯一穷举 match；`model.rs:1910` 有
  `UserPrefs`（**刻意偏离原方案**：只收窄入参类型，没物理拆 struct）。
  留着那句话的代价是具体的 —— 谁照它动手，会去做四件已经做完的重构。
- **尚未开发的功能：已全部做完**（FR-001~027 逐条核过，无遗留项、无第二个静默失效开关）。
  docs/13「非 GPT 主 Key 支持 Codex 工具」也**已闭环**：从 Codex 自己的日志库
  （`~/.codex/logs_2.sqlite`）取证到 opus 主 Key 下 **9/9 次调用全走 `exec`**、
  MCP 与 `tool_search` 链路都通，故原计划的「沙箱工具拍平」**不做**（前提被证伪，详见 docs/13 第十一节）。
  顺带修掉一处协议映射偏差：`developer` 角色原被降级成 user，现与 `system` 并列
  —— Codex 的 **skills 就装在 developer 消息里**（不是工具），降级会削弱「必须使用该 skill」这类强指令
- **第三轮审查已清空（2026-08-22，v0.1.29 之后）**：17 条确认缺陷全部修完，每条都做过
  **故障注入**（去掉修复后对应测试必须变红，没红的当场重做注入手法）。按「用户看得见什么」分类：
  - **静默给错结果**：结构化输出约束（`response_format` ↔ `text.format`）跨协议被整个丢掉
    → 请求 200、模型回散文、客户端 `JSON.parse` 炸掉而日志毫无线索；Kimi 余额有端点无字段
    （snake_case `available_balance` 缺失，camelCase 那个是 Novita 的、量纲还不同，**别合并**）。
  - **数字会当着用户的面变小/变错**：90 天滚动删桶让「累计用量」每 90 天掉一截
    （新增持久化的 `retired`，快照版本 2→3）；v1 用量文件的 `entries` 重启一次就永久消失；
    「今日用量」比「累计」慢一分钟（未落盘增量没并进当天桶，已收进后端 `daily_usage_buckets`
    —— 只读视图**不得抬基线**，抬了那段就再也不落盘）；计费倍率填 `"inf"` 能把金额撑成
    $18446744073（`f64::INFINITY` 能过 `> 0.0` 那道门）。
  - **代理自己造成的失败算在上游头上**：被故障转移预算掐短的尝试计入熔断（排在预算末尾的
    候选每轮都被削短 → 池里最好的备用反而先熔断，系统性偏置）；`retry_after_hint` 只在
    「给了头的候选之间」取最小，没给头的不参与 → 一个撞配额的 Key 仍能把整池按 300s 停摆
    （同一误伤的第二条路径）。
  - **说一套做一套**：桌面端 MCP 只写 `Claude-3p/`，而「切回官方」会把 deploymentMode 复位成
    1p 却刻意保留 MCP 注册 → 那句「大脑聚合继续可用」是假的（改为两个部署目录都写，
    `is_mcp_registered` 用 **all 而非 any**）；导入配置带走 `proxy_running_categories`
    → 新机器上「用户从未点过启动」就替他改写了 `~/.claude/settings.json`；
    「测试查询」绕过 `isValidHttpUrl` 却照样落盘。
  - **排障时看到的是假现场**：流式失败的链路快照把下游原始请求体当成「上游请求」
    （跨协议时根本不是一回事，而 400 的成因几乎全在转换里）；折叠日志展开后看的是第 1 次
    的正文而表头是最近一次；短路窗口内每次客户端重发都记一条「已忽略熔断兜底重试」
    —— 那件事没发生，还把有用事件挤出 MAX_EVENTS 环。
  - **其余**：日志保留期只在启动时清（托盘常驻用户永不生效，已挂到写线程跨天重开那一刻）；
    上游按 `max_tokens` 截断在默认配置下完全不可见；新增 Key 全部 `priority=999`；
    桌面端还原中途失败丢 `.synaroute-created` 标记（不可自愈）；
    切分类时在途 `loadCategory` 把上一个分类的 Key 写进新分类页（`loadCategory` 无轮询纠正）。
  <br>**注入手法上踩过的两个坑**（写在对应测试注释里，别重犯）：① 想用「把文件换成目录」
  让 `remove_file` 失败，但 `with_rollback` 先对全部路径拍快照、对目录 `fs::read` 直接失败
  → 还没进 op 就返回，那个窗口压根不会打开（注入后测试恒绿 = 什么都没测到）；
  ② 想用打 500 把 Key 打到熔断，但 **5xx/429 刻意不计熔断**（不罚好 Key），永远打不出来。
  <br>**另修掉一个自己写的假红**：那条短路窗口用例最初按「整体计数比较」写，十轮里假红过一次
  —— 窗口只有 5s 而套件里几十个 tokio 用例并行，机器一卡就超窗。已改为**逐条判定**
  （只对响应体带短路专属文案的请求断言），并加「至少要有一次真被挡住」防止用例悄悄空转。
  <br>**并顺着另一次假红挖出一条真缺陷**：`ccswitch` 导入的库副本名是
  `synaroute-ccswitch-{pid}-{纳秒}`，而 `Utc::now().timestamp_nanos_opt()` 本机实测量化粒度
  **只有 100ns** —— 单线程连续读 20 万次有 5.3 万次与上一次完全相同（26%），
  8 线程并发 16 万采样只剩 1.9 万个不同值（**88% 撞车**）。撞名后一个的 `remove_file`
  会删掉另一个正在打开的副本，报 `unable to open database file`（套件约每 10 轮红一次；
  生产形态是用户连点两下「从 cc-switch 导入」，而那句报错把人指向「表结构可能已变」）。
  已加进程内自增序号。<br>⚠️ 这条的**测试也踩过坑**：最初写成「连续调 1000 次断言互不相同」，
  去掉序号照样绿 —— `db_copy_path` 自身开销就够拉开 100ns，单线程压根撞不上。
  改成并发 8×2000 后注入即红（16000 次只得 15179 个不同名）。
  **教训：测并发缺陷的用例必须并发地写，顺序版给的是假的安全感。**
- **余额查询与图标预设已按 cc-switch 取证对齐（2026-08-22）**：判据直接读用户本机
  `~/.cc-switch/cc-switch.db`，不是文档推测。两条硬结论：
  - **它的余额查询不是固定候选链，而是每个供应商一段可编辑的 JS `usage_script`**
    （存 `providers.meta`）。用户那两个站（`Sub2API` = sub.100xlabs.space、
    `「林夕」公益站` = k40.shengqainbang.cn）配的端点都是 **`{{baseUrl}}/v1/usage`**。
    我们此前只抄了它 extractor 的 `??` 字段链、**没抄端点** —— 兜底打
    `/v1/dashboard/billing/subscription`，而 NewAPI 系在那里返回 `hard_limit_usd`
    （配额上限，恒 10000）。**这就是「su2api 全查回 10000 USD」的根因**，
    与「取值路径」无关，怎么调都没用。已改为三条按序探测 + 命中即写回
    （`resolved_url_template` → `Store::set_balance_query_url`），
    只在「用户没填 url 且域名认不出」时探测。
    <br>**刻意没做**：照搬那套用户可编辑 JS（要引入 boa/quickjs + 沙箱 + 超时，
    而绝大多数用户不会写 JS）。若日后真要做，取证已在这里。
  - `icon`/`icon_color` **只有 3 条内置官方模板有值**（20 条 provider 里），
    16 个中转站全是 `None` —— cc-switch 也没给中转站图标，它只是有那个入口。
    三个官方色已对齐实测值（anthropic `#D4915D`、openai `#00A67E`、gemini `#4285F4`），
    挑选器抽成 `BrandPresetPicker` 供厂商页与 Key 编辑器共用（Key 的图标来自其厂商，
    `ProviderKey` 刻意不加平行的 icon 字段）。
  <br>📎 顺带记下：它还有 `provider_endpoints`（多候选 base_url）、`model_pricing`
  （按模型单价，我们是按 Key 倍率）、`usage_daily_rollups`（按天×模型×provider 的用量）、
  `provider_health`、`proxy_request_logs` 等表 —— 这些**我们没有对应实现**，
  想扩功能时那是现成的参照。
- **最大单次输出：「表落后于新模型」已按机制治根（2026-08-22）**。上次只做了「不用用户手填」，
  但内置表止于 Claude 4-5 系 / 各家老版本，于是**每出一个新模型就静默掉到全局兜底 8192**：
  实测 `claude-opus-5`/`sonnet-5`/`fable-5`（官方 128k）、`glm-6`（glm-5 是 96k）、
  `deepseek-v5`、`qwen4-coder`、`gpt-6`（gpt-5 是 128k）全中 —— 用户只看到「回答莫名断了」。
  <br>两条机制 + 两条**机械校验的不变量**（靠注释提醒靠不住，上一轮就是这么漏的）：
  - Claude 侧 `claude_generation_floor`：按「同档位、世代不晚于它」取最大。
    **必须带档位** —— 跨档位会让 `claude-haiku-4-9` 拿到 opus 的 128k（haiku 只有 64k）→ 上游 400。
  - 非 Claude 侧：**家族兜底行（裸家族名）的语义 = 该家族当前已知最好值**，不是最老值。
    真的更低的现役老型号显式列在它之前（`find` 取首个命中）。
  - `family_default_is_at_least_family_max`：兜底行 ≥ 家族内任何具体行。加新行忘了同步就红。
    ⚠️ 判据是「**不含数字**的裸家族名」，不能只看「是否为另一条的前缀」——
    `glm-4` 是 `glm-4-6` 的前缀但它是具体版本，当成兜底行会报假警（写测试时踩过）。
  - `more_specific_rows_come_first_in_both_tables`：顺序反了**不报错、值只是悄悄变小**
    （`claude-opus-4-5` 排到 `claude-opus-4` 之后 → 64k 永远拿不到）。
  <br>**数值取证**：Claude 5 全族与 4.6 之后各代 = 128k（platform.claude.com 各 what's-new 页 +
  AWS Bedrock model card + Vertex AI 合作模型页；4.6 公告原文「double the previous 64K limit」
  同时反证 4.5 系 64k 是对的）。
  <br>**并反转了一条旧决策**：旧注释写「拿不准取家族下限档」（怕填大了 400），前提是
  「同族片段总能命中」，而已实测它不能。两种错法代价不对称 —— 填小 = 静默截断查不到原因；
  填大 = 上游 400，而那句 `max_tokens: X > Y, which is the maximum allowed` **自带正确答案**。
  按「静默错比响亮错更糟」宁可偏大。
- **THINKING_SIGNATURE_INVALID 不是我们的 bug**（2026-08-22 逐处核对）：同协议直通只改顶层字段、
  跨协议只映射 `thinking.budget_tokens` ↔ `reasoning.effort`、响应侧**从不伪造** thinking 块
  （全仓生产代码无一处构造 `"type":"thinking"`）、`budget.rs` 只读不写。真实成因是**故障转移的
  固有代价**：思考块的签名由签发它的那个上游账号签，换 Key 后新上游验不了旧上游的名。
  已修的是呈现：400 不再报成「全部 Key 不可用」（那会把人送去查密钥/额度），
  并附三条可行动出路 + 一句「SynaRoute 不改写思考块」免得反复怀疑代理。
  <br>**刻意没做**：命中该错误就中断故障转移 —— 另一条候选可能**正是**签发那些块的 Key。
  <br>另：`status_code=502, upstream HTTP 400:` 这个格式**不是 SynaRoute 也不是 cc-switch 输出的**
  （前者全仓搜不到，后者格式是 `上游错误 (429): {...}`，已读其 proxy_request_logs 11869 行核对），
  那是中转站自己网关的日志行。
- 🔴 **局域网暴露的额度白嫖已堵（2026-08-27，docs/14 §20.8 唯一的安全级缺陷）**：
  `lan_exposure` 一开就绑 `0.0.0.0`，而转发路径把下游的 `authorization`/`x-api-key`
  **原样剥掉**再换上真实 Key —— 剥之前**从不校验**。于是同网段任何人打
  `http://<内网IP>:47100/v1/messages` 就能拿用户的付费 Key 跑一趟，无需任何凭据。
  实现在 [`lan_guard.rs`](src-tauri/src/lan_guard.rs)（挂在 `proxy` 模块下）。
  <br>**判据：只对非 loopback 强制令牌。** 本机放行不是省事 —— 要求本机也带令牌就得同步改
  **三份**客户端配置（CLI/桌面端/Codex），漏一份的表现是「接入完成但一直 401」，
  用户无从判断是配置还是代理坏了。
  <br>**令牌存 `secrets.enc` 不存 `config.json`**：① `AppSettings` 的字段会被前端批量
  `saveSettings` 覆盖（白名单漏键 → `#[serde(default)]` 补空串），而在这里失效方向是
  「鉴权静默失效」；② 主口令锁定时 `SecretStore::get` 返 `Err`，本模块把 Err 当拒绝，
  于是锁定态**自动 fail closed**，不用多写一行。
  <br>令牌在 `ProxyManager::start` 开局域网时就生成并落一条事件；有测试同时钉住
  「生成」与「可见」：只生成不落事件的表现是「怎么配都 401 而日志里什么都没有」。
  <br>🔴 **勘误（2026-08-27）**：这里原先写「落一条**带明文令牌**的事件……事件仍保留，
  它是**跨时间**的那份留存」。那个设计是**真实泄露**，已改为只落**指纹（前 8 位）**。
  明文进事件等于同时进了三个**用户会分享出去**的地方：① 诊断报告
  （`diagnostics.rs` 取最近 200 条 detail 原样入报告，而出口那道 `redact_config_secrets`
  只认**键名形态**与 `sk-` 前缀 —— 中文句子里的裸十六进制串一个字符都不掩，实测确认；
  更糟的是报告开头声明「本文件**不**包含：任何 API 密钥明文」）；
  ② `logs/*.jsonl`（`append_event_full` 先写文件再进内存环 —— exe 同级、非虚拟化、
  留 30 天、用户会直接 tail 并贴出来，**这一半比报告更大**）；③ 日志页截图。
  拿到任意一份的人只要能进同一网段，就能用用户的付费 Key。
  <br>「跨时间留存」这个理由在 B5（设置页可看/复制/重生成）落地之后已经不成立 ——
  **`LanSection.tsx` 现在是完整令牌的唯一出口**，删掉它用户就再也拿不到令牌。
  <br>⚠️ **改这个的时候漏了一处、被自己的新判据抓住**：401 响应体**仍写着**
  「令牌在应用的日志页里（搜「接入令牌」）」，而日志里已经只有指纹 ——
  照着去搜只能找到一个用不了的短串。这正是本仓「指错方向的提示比没有提示更糟」那条。
  已改为指向设置页，并把判据从「提到令牌」升级成「**指对地方**」
  （`body.contains("设置") && !body.contains("日志页")`）。
  <br>**教训**：摘掉一个信息源时，必须把**所有指向它的指路文案**一起改 ——
  漏掉的表现不是报错，是把用户送去一个空房间。
  <br>🔴 **11 条测试里只有一条能抓住最要紧的那个注入**：把 `accept` 的 `peer` 丢回 `_`
  并给 guard 传硬编码 loopback（= 缺陷本体，所有来源都被当本机），**其余 10 条全绿**。
  抓住它的是源码级判据 `accept_must_pass_the_real_peer_into_the_guard`。
  同 `route_meta` 那条教训：**覆盖了判定函数与分发函数 ≠ 覆盖了两者之间的接线**。
  四条注入（接线退回 / verdict 恒放行 / 无令牌退化为放行 / 不落事件）均验证变红。
  <br>**零棘轮抬高**（7 个相关文件余量全是 0）：把 `service_fn` 那 3 行换成 1 行
  `lan_guard::guarded(...)` 调用、并把只剩测试在用的 `service_fn` import 移进测试段，
  省出的行数正好抵掉 `#[path]` 挂载（写成单行）与 `ensure_token` 那一行。
  <br>**本机判定改走 `is_loopback_peer`（2026-08-28 评审）**：`std` 的
  `Ipv6Addr::is_loopback()` **只认 `::1`**，对 IPv4-mapped 形态 `::ffff:127.0.0.1`
  返回 **false**。当前绑 `0.0.0.0`（纯 IPv4）故生产路径碰不到，这层是为**双栈**准备的
  —— 见下一条：`::` 一开，本机连接就以 mapped 形态到达，裸判会让三端客户端集体 401，
  而那正是本机豁免存在的全部理由。失效方向是拒绝（不是洞），但会制造一个极难归因的支持案例。
  <br>⚠️ **归一只能用 `to_ipv4_mapped()`，不能用 `to_ipv4()`**：后者连
  IPv4-**compatible**（`::a.b.c.d`，已废弃）也转，而 `::1` 正落在那个形态里 ——
  `Ipv6Addr::LOCALHOST.to_ipv4()` == `Some(0.0.0.1)`，一个**非** loopback 的 v4 地址。
  于是「修 mapped」这个改动会把 `::1` 反过来判成非本机，制造出它本要消除的故障。
  有一条测试同时钉住这个坑与它的成因。
  <br>🔴 **绝不能把 `::ffff:` 整段当本机**：里面全是真实 IPv4 地址，
  `::ffff:192.168.1.5` 会绕过整个鉴权。这是本改动唯一可能引入的**安全**方向失效，单独一条判据。
  <br>**被拒次数与事件分开**：事件仍按 IP 去重（防扫描器刷满 `MAX_EVENTS` 环），
  但新增**不去重**的 `denied_count()` 进诊断报告。原实现只有前者，于是一个真在试探的攻击者
  **只留下一条记录然后永远沉默** —— 打 1 次和打 50 万次长得一模一样，
  而「局域网里有人反复撞令牌」恰恰是这个模块唯一想让人看见的信号。
  `SEEN` 集合同时加了 1024 个 IP 的上限（IPv6 下单机可轮换近乎无限源地址，
  而它是进程级只增不减的 `HashSet`）。
  <br>⚠️ **我自己写的计数测试第一版是 flaky 的**：`DENIED_TOTAL` 是进程级 static，
  而「记下 before → 打 3 次 → 断言差值恰好 3」会被同进程另一条**也会被拒**的用例
  （走真 HTTP 那条）插进来打破 —— `cargo test --lib lan_guard` 连跑 3 次**红了 2 次**，
  单独跑永远绿。已加测试段专用的 `DENY_COUNTER_LOCK` 串行化，连跑 5 次全绿。
  同 CLAUDE.md 里「`open_failed_line_count` 并进 `log_dropped_count` 会让
  `flush_logs_drains_the_queue` 当场变红」那条：**进程级计数器的断言必须串行化。**
- **代理监听改双栈（2026-08-28 评审）**：此前只绑 `0.0.0.0`/`127.0.0.1`，那是**纯 IPv4**
  socket，于是 **IPv6 客户端压根连不上** —— 表现是「同一个局域网里有的机器能连、
  有的报 connection refused」，而用户看不出区别在于那台机器走的是 IPv6。
  实现在 [`proxy_listen.rs`](src-tauri/src/proxy_listen.rs)（`#[path]` 挂 `proxy` 下，
  理由同 `lan_guard`/`log_rotate`：`proxy.rs` 余量为 0）。
  <br>**v4 是判据、v6 是附赠**：只有 v4 成功才算端口可用。反过来（v6 成功就接受）在
  Windows 上会造成真实错路由 —— 别人的进程占着 `0.0.0.0:P`、我们的 `[::]:P` 却绑上了，
  客户端连 `127.0.0.1:P` 落进那个**别人的**进程，而我们显示「已启动」。
  v6 绑不上一律静默（容器/精简系统里 IPv6 常被整个停掉，发 warn 对那些用户毫无行动价值）。
  <br>🔴 **`set_only_v6(true)` 必须显式设，别依赖平台默认值**：Windows/macOS 默认 1
  （`::` 只收 v6），**Linux 默认 0**（`::` 双栈通吃）→ 先绑 `0.0.0.0:P` 再绑 `[::]:P`
  会 `EADDRINUSE`。不设的话代码在 Windows 上跑得好好的，到 Linux 上 v6 绑定**静默失败**、
  退回 v4-only —— 也就是本模块要修的缺陷原样复发，且只在一个平台上。
  为此加了 `socket2` 直接依赖（**本就在依赖树里、只有一个版本**，零新增 crate，
  同 `libc`/`security-framework-sys` 的取舍）。
  <br>🔴 **两条「测试自己给自己留逃生口」的教训，都是注入实测抓出来的**：
  <br>① v6 用例第一版写成 `match &b.v6 { Some(..) => assert!(..), None => eprintln!("跳过") }`
  —— 那个 `None` 分支是逃生口：把 `bind_v6` 整个删掉（= 双栈功能没了，缺陷本体），
  **10 条用例无一变红**。已改为先自己绑一次 `::1` 独立探明本机有没有 IPv6
  （`ipv6_available()`），**能绑上就必须要求被测代码也绑上**。改完注入即红 4 条。
  <br>② `only_v6_must_be_set_explicitly` 用了 `production_slice`，而**模块注释里就写着**
  「为什么必须显式 `set_only_v6(true)`」→ 把那行代码删掉判据**照样绿**，注释替代码
  满足了断言。这是本仓第**三**次栽在同一个坑（前两次：`data-dir-env-name-must-match`
  命中自己注释里「❌ 已证伪的修法」；`userPrefsParity` 裸 grep `...rest` 命中
  `prefs.ts` 里**警告不要用 `...rest`** 的句子）。
  <br>已加 `custom_headers::production_code_only`（生产段再剥 `//` 系注释）作单一事实来源，
  并写了一次性脚本把**全部 19 条**源码级判据的字面量与被扫文件的注释交叉比对 ——
  只有这一条被污染，其余 18 条干净。**「代码里必须/不许出现某字面量」的判据一律用
  `production_code_only`，不要用 `production_slice`。**
  <br>**零棘轮抬高，`proxy.rs` 反而 3126→3105**：端口扫描那 20 行收进新模块，
  `SocketAddr`/`TcpListener` 两个 import 只剩测试在用（移进测试段）。基线已下调。
- **日志体积上限已实现（2026-08-27，docs/14 §21.1 B2，用户定调「滚动切分」）**：
  此前只有「按天滚动 + 保留 30 天」，两条管的都是**留几天**，**没有任何东西管一天多大**
  —— 用户一开 `logDownstreamRawEnabled` 一天几个 GB 完全可能，而盘满会连带把
  `config.json`/`secrets.enc` 的原子写搞挂，表现成一堆看不出关联的功能故障。
  实现在 [`log_rotate.rs`](src-tauri/src/log_rotate.rs)（`#[path]` 挂 `store.rs` 下，
  余量 0；改完 `store.rs` 反而 2956→**2938**，棘轮基线已下调）。
  <br>**两级，缺一级都不成立**：单文件 16 MB 滚 `.1.jsonl`/`.2.jsonl`；单日 16 个文件
  （256 MB）封顶，越界删**当天最旧**的。只做滚动 = 磁盘占用一分不少；
  只做「写满即停」= 日志恰好在排障最需要时消失。保最近是因为**开原始日志的人正在排障**。
  第 0 个文件**刻意不带序号**（用户会 tail 它、冒烟脚本遍历它、docs 里到处是这个名字）。
  <br>🔴 **加滚动就必须同时改清理判据，那是一件事**：`cleanup_old_logs_in` 原先
  `strip_suffix(".jsonl")` 再按 `%Y-%m-%d` 解析，而 `"2026-08-27.1"` 解析**失败**
  → 分片**永不被清理**。保留期看着在工作、实际只管住每天第一个文件，
  而磁盘占用这个方向**永不自愈** —— 正是本功能要解决的问题本身。判据收在 `parse_name`。
  <br>🔴 **8 条注入里只有源码级那条抓住了最要紧的**：把写线程改回裸 `write_all`
  （= 上限完全不生效），其余 10 条用例因为都直接构造 `OpenLog` 而**照样全绿**。
  同 `route_meta` / `lan_guard` 的 peer / `mcp::handle_http` 那三次：
  **单元覆盖了组件 ≠ 覆盖了调用它的那条线**，漏掉接线的表现恰恰是静默的。
  <br>另有一条 `#[ignore]` 端到端实测（真写 16 MB，同 `perf_probe.rs` 的模式）：
  源码级判据只证明「调用点在」，它证明「跑起来真的会滚」。实测第 0 个精确停在 16 MB。
  <br>**补修两处（2026-08-27 评审）**：
  ① **滚不动时会每写一行扫一次目录** —— `open` 新分片失败（权限/盘满/杀软锁文件）后
  `size` 仍 ≥ 上限且 `idx` 未变，于是下一次 `write_line` 又进 `roll()` → `existing_indices()`
  → `read_dir`。开着请求日志的转发热路径上那是**每条日志一次目录扫描**，
  而触发条件（盘满）**正是本模块存在的理由** —— 不修的话它会在要解决的那个场景里变成性能悬崖。
  已收成 `give_up_rolling`（`size` 归零 + 告警只发一次）。
  ② **第二条丢日志路径不计数**：写线程 `OpenLog::open` 失败时 `open = None; continue`，
  那一行**无声消失**，而 `log_dropped` 只计队列满。危害在诊断报告只打一个数字、
  用户与排障者都拿它当「是否丢过日志」的答案 —— 盘满时它读 0 而日志正在丢。
  已加 `note_open_failed_line` / `open_failed_line_count`，报告**单独打一行**。
  <br>🔴 **刻意不相加**：两条成因与处置都不同（写得太慢 → 等等看；压根写不了 → 看磁盘和权限），
  合成一个数字会让排障拿不到方向。还有个务实理由 —— 后者是**进程级 static**
  （写线程拿不到 `&Store`），并进 `log_dropped_count` 会让「本 Store 没丢过日志」这类断言
  被同进程其它测试污染：`flush_logs_drains_the_queue` 当场就红了（第一版实际踩到）。
- **`UserPrefs` ↔ `pickPrefs` 补上机械判据（2026-08-27 评审）**：
  [tests/userPrefsParity.test.ts](tests/userPrefsParity.test.ts)，从 Rust 源码抽字段名对账。
  <br>🔴 **此前它只是 `model.rs` 里的一句注释**（原文就写着「**判据**：本结构体的字段集
  必须与 `prefs.ts` 的 `pickPrefs` 逐字段对齐」）—— 把一条纪律称作判据却没有任何机械检查，
  正是本仓「判据存在 ≠ 判对了维度」那条教训（第一例是按**文件名**判私钥）。
  而五条跨语言 parity 测试里，**唯独漏了这条已知会以 P0 形态复发的**。
  <br>失效链：Rust 加字段 → 忘了同步 `pickPrefs` → `saveSettings` 缺键 →
  `#[serde(default)]` 补 false → `apply_to` 写回。用户视角「切个主题，刚开的开关就没了」。
  已发生过两次：两个悬浮球开关；`auto_start` 方向相反（把**刚关掉**的自启动装回系统，P0）。
  <br>双向注入均变红：Rust 加字段报出 `someNewToggle`；前端多加 `autoStart` 被独立那条
  「后端自管字段」拦下。
  <br>⚠️ **写它时踩了本仓记录过的假阳性**：裸 grep `...rest` 命中的是 `prefs.ts` 注释里
  **警告不要用 `...rest`** 的那句话。同 `data-dir-env-name-must-match` 第一版命中自己注释里
  「❌ 已证伪的修法」。已改为先剥注释，并加一条 `toContain("export function pickPrefs")`
  防止剥过头变成空洞的绿。**判据说「代码里别这么写」，就只能看代码。**
- **模型锁只增不扫已修（2026-08-27 评审）**：`model_locks` 的条目只在「该模型成功一次」时
  被 `decay_model_lock` 删除（减半到 0），而一条「什么模型都 404」的 Key 上**成功永远不会发生**
  —— 用户每换一个模型名就多一条，全部随 `HealthState` 进 `config.json`，
  而健康态每次落盘都整份序列化。是单调增长的持久化状态，方向上永不自愈。
  <br>已加 `sweep_stale_model_locks`，挂在**唯一会让该表变大的地方**（`record_model_unavailable`
  的写锁内，不额外加一次 read-modify-write）。
  <br>🔴 **判据刻意不是「到期就扫」**：`fail_count` 是退避阶梯的记忆，到期下一秒就扫掉会让
  「每隔几分钟失败一次」的模型永远停在第一档 120s —— 正是 `decay_model_lock` 注释里
  「成功即删」要避免的高频白打上游。阈值取 2× `MODEL_LOCK_MAX_MS`（1 小时）。
  对 `model_lock_active` / `active_model_lock_count` **无语义影响**（两者只看 `until > now`）。
  <br>⚠️ **我自己写的第二条测试声称「判据放宽成到期就删时会一起变红」，注入证明那是假话**
  —— 它照样绿（用例里压根没有「刚到期」的条目）。已补上使该声称成真。
  同「注入不变红时先怀疑用例没压到那个分支」那条。
  <br>**另一条不需要测试**：「扫描必须排在 `entry()` 之前」由**借用检查器**保证 ——
  挪到之后是 E0499，编译不过（实测确认）。已把注释改为归功于编译器，
  而不是假装有测试在守：把硬保证写成软保证是退步。
- **`headers_json` 已接上（2026-08-27，docs/14 §21.1 B1）**：此前是纯后端死字段
  （定义、落盘、诊断会脱敏，但**转发零读取、前端零 UI**）。真实需求存在：
  OpenRouter 要 `HTTP-Referer`/`X-Title`。实现在
  [`custom_headers.rs`](src-tauri/src/custom_headers.rs)（挂 `proxy` 下）。
  <br>⚠️ **旧文档把它写成「Key 编辑器里那个输入框」—— 根本没有输入框**，
  与 `upstreamRetryEnabled` 同一个错法（都是从 docs/14 转述而没核实前端）。
  **判据必须落到代码，转述不算取证。**
  <br>**两道防线方向不同，缺一不可**：保存时**拒绝并说明**（静默忽略会让人以为生效了，
  然后去查中转站/网络）；转发时**静默过滤**（字段在有 UI 之前就存在，用户可能手改过
  `config.json`，而放一个 `authorization` 过去会顶掉真实 Key → 上游 401，
  日志只显示「鉴权失败」，没人会想到是自定义头干的）。合并位置刻意在**鉴权头之前**。
  <br>🔴 **保留字段清单只有一份**：原 `proxy.rs::is_stripped_header` 移成
  `custom_headers::is_reserved`，它同时是「哪些下游头不透传」与「自定义头黑名单」。
  两个用途共用一份 —— 否则加新的代理自有头时只改一处，另一处静默成洞。
  前端那份由 `tests/reservedHeadersParity.test.ts` 从 Rust 源码抽字面量对账。
  <br>🔴 **第 5 次撞同一类接线盲区**（前四：`mcp::handle_http` / `route_meta` /
  `lan_guard` 的 peer / `log_rotate` 的写线程）：14 条校验用例全都直接调函数，
  于是**把字段从 KeyEditor 摘掉、或忘了放进保存 payload，它们照样全绿** ——
  而那就是「界面能填、存不进去」这个缺陷本身。已补三条源码级判据。
  <br>**零棘轮抬高，三个基线反而降**（`proxy.rs` 3137→3126、`KeyEditor.tsx` 1639→1624、
  `i18n.ts` 1500→1475）。腾空间靠抽同类字段成组件 + 清 **14 条死文案**。
  <br>⚠️ **清死文案踩过一个假阳性**：第一版把 `balance.tpl.*` / `settings.health.*` /
  `settings.failoverBudget.*` 这 17 条也报成死键，而它们是 `t(\`前缀.${变量}\`)` 拼出来的，
  删了界面会显示原始 key。正确判据是**先穷举全仓所有动态拼 key 的前缀**（只有 7 种），
  再逐条核实功能是否还在。同「别用 i18n 占位文案当演示数据判据」那一类。
- **局域网令牌的设置页 UI 已做（2026-08-27，docs/14 §21.1 B5）**：补的是**已上线功能的缺口**
  —— 局域网鉴权 v0.1.41 就发了，而在此之前用户拿令牌只能「去日志页搜『接入令牌』」。
  实现在 [`LanSection.tsx`](src/components/LanSection.tsx)（开关 + 令牌面板收在一起）
  + `lan_guard::{read_lan_token_from, regenerate_lan_token_in}` + 两个 IPC 命令。
  <br>🔴 **两条刻意行为**：① **读令牌只读、绝不生成** —— 生成点只有一个
  （开局域网时的 `ensure_token`），若读也生成，「打开设置页」这个纯查看动作会给没开
  局域网的用户凭空造出密钥库条目，且把单一生成点变成两个。
  ② **锁定态返 `Err`，不能退化成 `Ok(None)`** —— 后者在界面上是「还没有令牌」，
  于是用户点「重新生成」，而库里其实**已经有**令牌 → **所有已配好的局域网客户端立刻 401**，
  且用户不知道自己刚做了什么。这是本功能最危险的失效方向，专有一条测试盯着。
  <br>⚠️ **那条测试是补上来的**：原先只有一条用**未锁定**库的用例，于是把
  `Err(_) => Err(..)` 改成 `Err(_) => Ok(None)` **照样全绿** —— 锁定分支压根没被跑到。
  同「注入不变红时先怀疑用例没压到那个分支」那条。6 条注入最终全部变红。
  <br>**零抬高，三个基线反而降**：`lib.rs` 抽出 `usage_commands.rs`（腾 38 行）、
  `mockData.ts` 抽出 `mockData.events.ts`（腾 162 行）、`SettingsPage.tsx` 抽出
  `ToggleRow.tsx`（腾 54 行）。
  <br>⚠️ **抽 `ToggleRow` 顺带断了一个循环依赖**：第一版让 `LanSection` 从
  `SettingsPage` 导入 `ToggleRow`，而 `SettingsPage` 又导入 `LanSection` ——
  React 组件在模块循环里可能在求值时还是 undefined，是会偶发、难查的那类故障。
  <br>⚠️ **`read_lan_token_from` 的 `match` 分支里不许再取锁**：scrutinee 是
  `store.secrets.read()` 的临时 guard，它在整个 match 期间存活，分支里取 `.write()`
  会 RwLock 自锁、当场挂死。写注入验证时踩过，一条测试挂了十分钟才发现
  **不是「注入无效」而是「进程挂死」**。注入脚本因此加了每条超时。
- **Codex 模型目录已实现（2026-08-28）**：让**非 GPT 模型出现在 Codex 自己的模型选择器里**，
  并让「思考强度」档位由我们声明、由 Codex UI 真实呈现。实现在
  [`codex_catalog.rs`](src-tauri/src/tools/codex_catalog.rs)（`#[path]` 挂 `tools/codex.rs` 下，
  理由同 `lan_guard`/`log_rotate`：`codex.rs` 余量只剩 35 行）。
  <br>**官方机制是 `model_catalog_json`**（config.toml 的键，官方文档原文
  "Optional path to a JSON model catalog (applied on startup only)"），文件 schema 就是
  HTTP `/models` 端点那同一个类型（`ModelsManagerConfig.model_catalog: Option<ModelsResponse>`）。
  cc-switch 从 v3.16.0 就走这条（生成 `cc-switch-model-catalog.json`），codexloom / moon-bridge /
  cloudpods aiproxy 也都是。
  <br>🔴 **两条通道互斥，不能都做**：`StaticModelsManager::raw_model_catalog` 把
  `_refresh_strategy` 与 `_http_client_factory` 整个丢弃、`refresh_if_new_etag` 是空实现
  → **配了目录就永不联网**。选本地文件而非改 `/v1/models` 响应的理由：① 那条路会写
  `~/.codex/models_cache.json`，而它是**全局单文件、无 provider 维度**（只有一份
  `fetched_at`/`etag`/`client_version`），「切回官方后会不会读到我们的列表」没有字段能保证；
  ② 要改 `proxy.rs`（余量 0）。代价是改模型列表要重启一次 Codex（同
  `rewrite_registered_clients` 那条已知代价）。
  <br>**顺带解释了此前那个 workaround 的根因**：`active_efforts` 的注释写「Codex Desktop 对
  自定义 provider 不下发 `reasoning.effort`」—— 因为 Codex 只对
  `supported_reasoning_levels` 非空的模型显示并下发档位，而未知模型走 fallback metadata、
  那个字段是 `[]`。声明了档位，UI 就变成真的，`active_efforts` 退回成兜底。
  <br>**四条实测判据**（codex-cli 0.150.0-alpha.8，隔离 `CODEX_HOME` + `codex debug models`）：
  `base_instructions` 或 `model_messages.instructions_template` **至少有一个**（都省 →
  **Codex 启动即报错、完全起不来**）；目录是 **full replacement**（只放我们 2 条 → 官方 10 条
  全消失）；非 GPT 名字**不被过滤**（`claude-opus-4-8` 原样保留，与 Claude 桌面端那个 `sD()`
  完全不同，**不需要** `claude-synaroute-` 前缀）；`minimal_client_version` 是**字符串**
  （官方单测里那个数组 `[0,99,0]` 已过时）。官方 `priority` 占 **1~43**，故我们从 50 起。
  <br>🔴 **`supported_in_api` 必须为 `true`**：`ModelPreset::filter_by_auth` 是
  `chatgpt_mode || supported_in_api`，而我们走 `experimental_bearer_token` →
  `chatgpt_mode = false`。给 false 的表现是模型**静默从选择器里消失**。
  <br>🔴 **档位一律声明六档 `low/medium/high/xhigh/max/ultra`，判据是「能不能到达上游」而非「上游会不会认」（2026-09-07 反转，
  用户实报 `gpt-5.6-luna`）。别照旧版改回四档（补齐到六档的全程见 [docs/14 §27](docs/14-交接与待办清单.md)）。** 三种协议都送得到：Anthropic → `convert.rs` 算成
  `thinking.budget_tokens`（**生效由我们保证**，`max`→65536、`ultra`→131072）；原生 Responses → 原样透传；
  Chat Completions → `effort_for_chat_completions` **区间转换**成顶层 `reasoning_effort`
  （Chat 只认到 high，故 `xhigh`/`max`/`ultra` **一律钳到 `high`**——钳而不丢，丢 = 不发字段 = 上游按默认档思考 = 选了最高档反而降档）。
  <br>旧口径是「只要有一条在册 Key 走 Chat 就整组不声明」，依据是 cc-switch 用 22 家预设换来的
  结论：只暴露「思考开/关」的供应商（Kimi/GLM/Qwen/MiniMax/MiMo/SiliconFlow）调档位没有效果。
  🔴 **那条取证是真的，但它支撑不了那个口径** —— 它说的全是**非 GPT 供应商**，而门按 protocol
  一刀切，于是真正认 `reasoning_effort` 的 OpenAI o 系 / gpt-5 系一并被牵连：**官方 Codex 对
  GPT 模型显示四档，接入我们之后档位整个消失**，相对于不用这个工具是回退。
  <br>**代价不对称**：声明而上游忽略 = 用户切档位没变化，**与不用我们时完全一样**，不是我们造成的；
  不声明而上游其实认 = 用户**彻底失去**原生档位控制、只能改用应用内那个设置（`inject_default_effort`
  的兜底），这是**我们独有**的损失。原注释「一个『大多数时候生效』的选择器比没有选择器更糟」
  那句话的前提是**我们**在丢弃那个值 —— 这里我们没有丢，不确定性完全在上游侧。
  <br>随之而来的诚实义务：接入消息里**只在真有 Chat Key 时**加一句「档位在那些 Key 上是否生效
  取决于上游」（有依据说得精确，protocol 是已知的），措辞是**条件句** —— 写「不会生效」在 OpenAI
  官方那类上游上是假话，有判据钉住这一点。5 条注入全变红，含一条打在**真实调用点**上的
  （`apply_note` 必须收到真实 keys —— 11 条 apply_note 用例全都直接调函数并自己传 keys，
  把 `apply_at` 那行改成 `&[]` 它们照样全绿，第 22 次同类接线盲区）。
  <br>🔴 **勘误（2026-09-07 补齐后）**：本段曾写「声明的档位只有 `low/medium/high/xhigh`、**不含 `max`/`ultra`**，因为
  `effort_to_thinking_budget` 对它们走 `_ => return None` = 不开思考」——**那个理由已作废，别再照它改回四档**。同日就把 `EFFORT_LEVELS`
  补到官方六档、给 `max`/`ultra` 真实预算（见上一条与 [docs/14 §27](docs/14-交接与待办清单.md)）。官方 per-model 档位数其实不一（5.6 系六档、5.5 系四档），我们一律声明六档：
  少声明 = 用户彻底失去那两档，多声明 = 靠三条区间转换兜住。判据 `the_declared_levels_match_the_official_binary` 拿**官方二进制实测值**逐个对账（不是与 `EFFORT_LEVELS.len()` 自比 = 重言式），用 `production_code_only` 剥注释。
  <br>**`tool_mode` 把 docs/13 那 900 条统计对上了官方名字**：官方基底实测
  `gpt-5.6-*` = `"code_mode_only"`（exec 沙箱那 241 条）、`gpt-5.5`/`5.4`/`5.2` = **`null`**
  （顶层 tools 那 73 条）。`claude-opus-4-7` 那 18 条走的就是 `null` 形态，我们一律发 `null`。
  也就是说工具承载形态从「受模型名支配」变成**我们显式声明**。
  <br>🔴 **基线是「Codex 今天对未知模型用的那份 fallback metadata」，不是官方 GPT 条目**。
  逐字段对着 `model_info_from_slug` 抄，**只改四项**（`visibility` none→list、
  档位 []→六档、`priority` 99→50+i、`context_window` 恒 272000→有取证时用真实值）。
  **刻意没改**：`apply_patch_tool_type` 保持 `null`（fallback 就是 None，也就是说非 GPT 模型
  今天**没有** apply_patch 工具、一直用 shell 改文件；给 `"freeform"` 是新增一个未验证的工具，
  而本轮判据是「不退化」不是「顺手增强」）、`include_skills/plugin/apps_usage_instructions`
  全 `false`（⚠️ `include_apps_usage_instructions` 在 `ModelInfo` 里是
  `#[serde(default = "default_true")]`，**省略它会变成 true**，那就悄悄开了一个 fallback 下
  关着的开关）、`truncation_policy` 用 **bytes** 不是 tokens（官方 GPT 条目用 tokens，
  fallback 用 `bytes(10_000)`，抄错这一个键会改变工具输出的截断行为）。
  <br>🔴 **顶层 `model` 改成「已有值且仍可服务就不覆盖」**：`get_default_model` 开头是
  `if let Some(model) = model { return model }` —— **config.toml 的 `model` 一旦有值就赢**，
  目录里的 `isDefault` 根本不参与，而 Codex 会把用户在 `/model` 里的选择写回这个键。
  旧实现无条件写，于是每次接入（改端口/Key 变动都会触发重写）都把用户刚选的模型冲掉。
  cc-switch 修过同一条。第三支是「已有值但不在列表里 → 换成首个」，不换的话 Codex 会拿一个
  我们服务不了的名字去请求。
  <br>**空模型列表既不写目录也不写指针**：`{"models":[]}` 会让 Codex 对着空列表挑默认模型
  （行为未验证），而用户在菜单里一个都选不到 —— 比回落官方条目糟得多。真实成因是
  「无启用 Key」或「多 Key 交集为空」。
  <br>**不认领用户自己的 `model_catalog_json`**：判据只有文件名（`pointer_is_ours`）。
  cc-switch 为此修过一条（#6087）—— 它早期版本无条件把指针指向自己的文件、丢弃用户路径，
  而且**改过的指针不会被还原**，只能发公告让用户手动指回去。
  <br>**漂移新增一支 `CatalogFileMissing`，优先于所有 provider 形态**：不单独判会落进
  `OurTablePointsElsewhere`，那句告警说「我们的表指向别处」并把**我们自己的**端点回显给用户
  —— 而真实情况是 Codex 一启动就报 `failed to parse model_catalog_json` 然后退出。
  「指错方向的告警比没有告警更糟」那条。
  <br>🔴 **系统提示词内嵌了官方 `prompt.md` 逐字节副本**（20903 字节，Apache-2.0，
  声明在 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)）。我第一版写的是 ~1 KB 自撰提示词，
  理由「含 based on GPT-5 的错误陈述 + 许可风险 + 版本漂移」——**前两条是错的**：那句在
  `DEFAULT_PERSONALITY_HEADER` 常量里，`prompt.md` 全文零 `GPT` 字样、模型中性；
  openai/codex 是 Apache-2.0，逐字再分发合法。真正推翻它的是
  `model_info_from_slug`：**今天**没有目录时 Codex 给未知模型填的就是
  `instructions_template: Some(BASE_INSTRUCTIONS)`，而那就是 `prompt.md`，
  里面有 `# Tool Guidelines` / `## Shell commands` / `## update_plan` 三节工具契约。
  换成短的 = **静默削弱现有工具调用能力**，正是本功能要保住的东西。
  <br>⚠️ 我那条「短一点是安全的」推断的破法值得记：旁证是 `codex debug prompt-input`
  ——`input[]` 里那条 9965 字符的 developer 消息由 Codex 自己注入（skills/escalation/sandbox），
  与本常量无关。**那个观察对，但结论跳了一步**：Responses API 的 `instructions` 是
  **顶层字段**，压根不在 `input[]` 里，那条探针从头到尾没看见过本常量。
  用「看不到差异」当「没有差异」，是本仓记过多次的那类假绿。
  <br>**16 条故障注入全部验证变红**，另有一条 `#[ignore]` 端到端用**真实 codex 二进制**
  校验（`catalog_is_accepted_by_the_real_codex_binary`，实测解析出 2 条、顺序正确）：
  源码级判据只证明「调用点在」，它证明「Codex 真的读得懂」。
  <br>⚠️ **探针准备**：Desktop 包内那份 `codex.exe` 在
  `C:\Program Files\WindowsApps\OpenAI.Codex_*\app\resources\` 下带 ACL、**不能直接执行**，
  要先 `cp` 出来（307 MB）。跑法：
  `SYNAROUTE_CODEX_PROBE=<path> cargo test --lib catalog_is_accepted_by_the_real_codex -- --ignored`。
  <br>🔴 **注入脚本自己踩了「恒绿的门」那个坑**：第一版用
  `cargo test --lib <fn_name> -- --exact`，而 `--exact` 要求完整路径，只给函数名匹配到
  **0 个测试**、cargo 返回成功 → **14 条注入全部报「仍绿」**。已改为解析
  `test result: ok. N passed` 并在 `N == 0` 时判脚本失败。同 `invoke-command-must-exist`
  那条门「解析到 0 个就主动判失败」的教训 —— 只是这次栽在验证脚本上。
  <br>⚠️ **两条我自己写松的用例**（都是注入不变红才发现的）：① 判「不报某一支」时写成
  `assert_ne!(state, 那个特定值)`，而注入后返回的是同一变体但 `path` 不同的值 —— 不等、照样绿，
  应该 `matches!` 判变体；② 更根本的一条：那个场景里 `is_intact` 仍为真、直接
  `return Intact`，**压根走不到被注入的那段** —— 必须让 config 因**别的**原因不完好
  （用了端口漂移）才压得到。同「注入不变红时先怀疑用例没压到那个分支」那条。
  <br>**零棘轮抬高**：`tools.rs` 两处都是**一行换一行**（分发点改传参、还原点改函数名），
  目录生成 / 顶层 `model` 决策 / 告警文案全收在新模块（`wire_into`、`missing_catalog_warning`），
  `codex.rs` 净增 16 行（898/900，**余量只剩 2** —— 下次动它必须先腾）。
  当前基线 `cargo test --lib` = **907 passed / 0 failed / 5 ignored**，clippy 干净，
  `npm run gates` 全绿，`tsc --noEmit` 干净。
  <br>📌 **仍未验证（真机才能闭环）**：接入后在 Codex Desktop 里①菜单是否真的列出非 GPT 模型、
  ②档位选择器是否出现且切换生效、③工具与 MCP 是否与今天一样正常（尤其 `tool_search` 那条
  MCP 延迟检索链，docs/13 §11 有取证基线可对照）。
  <br>✅ **①②已真机验证通过（2026-08-28，用户截图为证）**：接入后重开 Codex Desktop，
  模型菜单列出了目录里的 **8 条**，其中 **`5.3 Codex Spark`（`gpt-5.3-codex-spark`）
  在官方基底里根本不存在**（用户日志里就是 `Unknown model … fallback`）——
  它只可能来自我们的目录，这是决定性证据；同时官方 visible 的 `gpt-5.2` **消失了**，
  full replacement 在 UI 层面也确认。右侧面板出现「推理强度：高」，**②档位选择器成立**。
  <br>🔴 **我此前那句「cc-switch 那句『Codex app 不支持多模型选择』已过时」——
  结论是对的，但当时的依据（asar 静态取证）不足以支撑它，中途一度撤回过。
  现在有实测了。** 教训不是「猜对了就行」，而是：**没有第三方印证时，
  静态取证只能提出假设，不能下结论** —— 那句话该等到今天才写。
  <br>⚠️ **一处偏差，尚未定性**：目录 9 条里 **`codex-auto-review` 没有出现在菜单**。
  我们给它 `visibility: "list"`，而官方基底给的是 `"hide"`。说明 **Desktop 前端在
  `visibility` 之外还有一层过滤**（疑似按 slug 硬编码排除 auto-review 这类内部模型）。
  对本功能无害（那本来就不该让用户选），但它意味着**「声明 list 就一定显示」不成立**，
  日后若发现某个模型莫名不显示，先查这一层。
  <br>③（工具与 MCP）仍未验 —— 那要代理在跑 + 真发一轮请求。
  <br>📌 顺带在真实数据上印证了 D4 那条修复：用户原本 `model = "gpt-5.3-codex-spark"`，
  它在可服务列表里 → `wire_into` **保留了它**，没改成列表首个。
  <br>📌 另一个观察：Desktop 把 slug `gpt-5.3-codex-spark` 显示成 **「5.3 Codex Spark」**，
  而我们给的 `display_name` 就是 slug 原文 —— 说明**前端对显示名做了美化**（去 `gpt-` 前缀、
  连字符转空格、词首大写），`display_name` 可能没被直接采用。非 GPT 名字会被显示成什么样
  尚未观察（`claude-opus-4-8` → ？），不影响功能但会影响用户能否一眼认出。
  <br>🔴 **收尾时抓出一条自己漏掉的、会让功能一半失效的缺陷**：`proxy.rs` 那行
  `active_model_of(category).unwrap_or(client_model)` 是**无条件覆盖** —— 用户在 Codex 菜单里
  选了模型、Codex 如实发过来，代理又把它换成应用内选的那个。「选择器做出来了、选了不算」，
  而且静默（日志里显示的是覆盖后的名字）。计划表 D4 里列了这条，实现时只做了
  `config.toml` 顶层 `model` 那一半 —— **那是 Codex 启动时读的默认值，和转发时的覆盖是两条
  独立路径**。已收进 [`model_choice.rs`](src-tauri/src/model_choice.rs)（挂 `proxy` 下）。
  <br>**判据按分类分支，因为两类客户端发模型名的动机根本不同**：Codex 是**用户在菜单里选**
  → 可服务就尊重、`active_models` 退成兜底；CLI/桌面端是**客户端按任务自动发**
  （haiku 干杂活、opus 干重活，三档映射存在的全部理由）→ 保持强制语义。
  在 CLI 那边也改成「可服务就尊重」会让 `active_models` 变成死字段：它发的三档名几乎总是
  可服务的，于是覆盖永不发生、用户设的「全部走 opus」静默失效。
  <br>**对照：`active_efforts` 没有这个问题** —— `inject_default_effort` 里写着
  「已带 effort（无论 Codex 何时开始下发）→ 尊重下游」，写它的人预见到了这一天。
  <br>顺带修掉两条**过时注释**（本仓最在意的那类分叉）：`active_models` 的「某些客户端
  （如 Codex）模型菜单是内置固定清单」已不成立；`active_efforts` 的「Codex Desktop 对自定义
  provider 不下发 effort」已被本轮改变，且它那句「仅在上游非原生 Responses 时注入」
  **早就与代码不符**（`inject_default_effort` 里 `let _ = upstream;`）。
  <br>本条 4 条注入全部变红，含一条**源码级接线判据**（`the_forwarding_path_must_go_through_pick`）
  —— 前四条单测都直接调 `pick`，把 `proxy.rs` 那行改回去它们照样全绿，那正是缺陷本身。
  这是第 7 次撞同一类接线盲区。**`proxy.rs` 反而 3105→3103，基线已下调。**
  <br>⚠️ **两处仍是「界面撒谎」，需要产品决策**：① 托盘「Codex 模型」快切子菜单
  （`tray_model_switch_enabled` 默认开）—— 修完之后它对「Codex 发来可服务名字」的场景无效，
  而接入 catalog 后那是常态，也就是**能点、几乎永远没反应**；② 前端没有任何
  「改了模型列表要重启 Codex」的提示，而 `model_catalog_json` 官方注明
  "applied on startup only"，用户加个 Key 后菜单不变、无从知道原因。
  <br>✅ **上面那两条已闭环（同日）**：
  <br>**①** 应用内选模型（主窗口下拉 + 托盘子菜单）改走
  `tools::codex::select_model` —— 它**同时**写 `config.toml` 的顶层 `model` 与
  `active_models`，两处指向同一个模型，故不会出现「托盘说切到 A、实际走 B」
  （同托盘代理启停那条「起=写、停=还原」的纪律）。
  <br>关键事实：`model` **不是** `model_catalog_json` 那种 "applied on startup only" ——
  `get_default_model` 在每次 session 初始化时读它，**新开一个会话就生效**，不必重启 Codex。
  托盘事件文案已从「即时生效」改成「新会话生效」。
  <br>三条刻意行为：没接入过就只写兜底（不凭空造 `config.toml`）；`model_provider` 不是
  synaroute 就一个字节都不动（用户可能正用 cc-switch 或官方登录）；空串（「跟随客户端透传」）
  **不动** `config.toml`（那个选项的语义就是「不干预」，删掉 `model` 键会连带清掉用户在
  Codex 菜单里的选择）。
  <br>🔴 **我第一版把 category 写死成 Codex，会让 CLI/桌面端的模型下拉静默失效** ——
  `set_active_model` 命令是收 `category_id` 的。抓住它的是 clippy 的
  `unused variable: category_id`，不是任何测试。分派现在收在 `select_model` 里
  （非 Codex 只转发 `set_active_model`），刻意不放 `lib.rs`：两个入口分两处写必然漂移。
  <br>**②** 提示落在**接入成功消息**里（`codex_catalog::apply_note`），**零前端改动** ——
  那条消息同时进「接入结果提示」与事件流（改端口 / Key 变动触发的客户端配置重写也落它），
  是这句话唯一必须落地的地方。`SettingsPage.tsx` / `KeyEditor.tsx` / `i18n.ts` 三个顶格文件
  一行都没动。顺带把 `apply_at` 里那 4 行 `model_note` 收成 1 行，**给 `codex.rs` 腾回 3 行余量**。
  <br>**本轮 9 条注入，7 条按预期变红，另两条各有结论**：
  <br>🔴 「`apply_at` 不再用 `apply_note`」**仍绿 = 真盲区** —— 没有任何测试检查过
  `apply_at` 返回的消息内容，把提示整段拿掉照样全绿。已在
  `apply_wires_the_catalog_pointer_and_the_file_together` 里补 `msg.contains("重启")`。
  <br>「`config.toml` 不存在时凭空造一份」**仍绿 = 判据重叠，不是盲区**：文件不存在时读出空串、
  parse 成空表、`model_provider` 取不到 → `ours` 为假 → 同样早退。两道门重叠已写进注释，
  门**保留**（早退的语义是「没接入过就不碰」，不该依赖另一道门的副作用成立）。
  同 CLAUDE.md 里 `B64_MIN_RUN` 那条「注入不变红先怀疑判据本身重复」。
  <br>⚠️ **源码级判据第一版报了假阳性**：查 `set_active_model(` 命中的是 `lib.rs` 里那个
  **同名 tauri 命令的定义行** `async fn set_active_model(`。已改为查带点的调用形态
  `.set_active_model(`。这是本仓第四次栽在「判据说别这么写、却没只看调用」上。
  <br>⚠️ **全量跑偶发红过一次**，根因不是功能：新加的测试临时目录用 `pid + 纳秒`，
  而本机 `timestamp_nanos` 量化粒度**只有 100ns**，同进程并发的两条用例撞到同一个目录、
  互删对方文件。已加进程内自增序号（同 `ccswitch::db_copy_path` 那条的修法），
  连跑 4 次全绿。
  <br>**棘轮两项下调**：`lib.rs` 2076→2074、`proxy.rs` 3105→3103。
  <br>**收尾审查又修出 5 条（2026-08-28）**，前两条有回归测试 + 注入验证：
  <br>🔴 **切模型抢走了「接入前快照」**：`select_model_at` 原走 `backup_and_write_bytes`
  （首写即锁），于是「接入前」这个时间点被提前到「因为切一次模型而第一次碰 config.toml 之前」
  —— 与 `write_without_locking_snapshot` 文档里记的那次真实事故**完全同类**
  （MCP 注册抢走 `.bak`，还原时把一份陈旧全量配置整份写回）。复现路径：接入过又还原过
  （`.bak` 已删）→ config.toml 里又出现我们的 provider（cc-switch 存的档 / 手改）→ 切一次模型。
  已改走 `write_without_locking_snapshot`：切模型不是接入，也不需要快照（还原时
  `config.toml` 整份从 `.bak` 恢复，`model` 键随之回到接入前的值）。
  <br>🔴 **写 config.toml 与写 `active_models` 的顺序反了**：原先先落兜底口径，于是客户端配置
  写失败（Codex 正占着文件 / 权限不足，真实会发生）时托盘显示已切到 A、Codex 仍用 B ——
  **正是这个函数存在的目的所要消除的那个现象**。已改成「先写客户端配置、成功后才动兜底」。
  <br>`model_choice::pick` 判据用 trim 后的形态、返回却是原串 → 带空白的名字判得出、
  却路由不到（`resolve_model` 拿到的是另一个字符串）。已返回归一后的值。
  <br>两处**注释过度承诺**，按实际收窄：`context_window_across_keys` 说「所有启用 Key 上都成立」
  ——实际只有**填过** `context_window` 的 Key 参与取最小值，没填的 Key 可能更小（取证缺失的
  固有限制，失效方向是上游 400、响亮）；`restore_side_files` 说「都汇总上报」——**不早退**是真的，
  **都上报**只做到「第一个错误 + 已完成项」。
  <br>**全局机械扫查（生产段、剥注释）结论**：`unwrap` 20 处（11 在 `perf_probe` 的
  `#[ignore]` 探针里，其余是「常量头值」或「前面刚判过 `is_none` 就 return」）、`expect` 21 处
  （启动路径失败即崩 + 常量必然合法 + 2 处不变量断言）—— **无缺陷**。
  密钥泄露维度：敏感词 × 输出汇的交集只剩 2 处，都是 `format!("Bearer {secret}")` 构造鉴权头
  （必须的），**没有任何密钥进日志/事件/错误消息的路径**。
  <br>⚠️ **建议级（未改）**：`proxy.rs:1961` / `:2551` 那两处 `expect("…必然已收集")` 依赖
  人工维护的跨语句不变量（`sse_dir` 与 `tool_sets` 是「同一个条件」），破了就 panic 在转发
  热路径上。用类型把两者绑成一个 `Option<(dir, sets)>` 可让编译器保证，但那是重构、
  且 `proxy.rs` 余量为 0。
  <br>🔴 **我那个一次性扫查脚本自己被字面量污染了**：第一版自写「找 `#[cfg(test)] mod tests`」
  的最小实现，而 `codex.rs` 测试段里有一条源码级判据的**字符串字面量**
  `"\n#[cfg(test)]\nmod tests"` —— 切断点被推后 800 行，79 个 `unwrap` 里大半是测试代码的
  假命中。改用项目自己的 `scripts/lib/rust-source.mjs` 后降到 20 处。
  这是本仓第 **5** 次同类（前四：`data-dir-env-name-must-match`、`userPrefsParity`、
  `only_v6_must_be_set_explicitly`、`check-tailwind-tokens`）。**别再自己写第二份测试段判据。**
  当前基线 **907 passed / 0 failed / 5 ignored**（连跑 2 次），累计 **32 条注入**全部有结论；
  `npm test` 133 passed / 17 文件，`tsc --noEmit` 干净。
  <br>**把「建议级」与「只统计没细看」的维度全部做完，又修出两条真缺陷（2026-08-28）**：
  <br>🔴 **局域网令牌的常量时间比较有边界失效**：`lan_guard::constant_time_eq` 第一版写的是
  `let mut diff = (a.len() ^ b.len()) as u8;` —— `usize ^ usize` 再 `as u8` **只保留低 8 位**，
  于是长度差恰好是 **256 的倍数**时长度差异被整个丢掉（`3 ^ 259 == 256`，截断后为 0）。
  此后逐字节比较也全 0（短的那边超出部分取 0），函数返回 **true** ——「真令牌 + 256 个 NUL
  后缀」被判为相等。实际不可利用（HTTP 头值不允许 NUL，且攻击者得先知道真令牌），
  但这是判据在边界上静默失效。已改为 `u8::from(a.len() != b.len())`（仍不提前 return，
  不泄露长度）。⚠️ **原有那条测试的长度差全是个位数，所以它一直是绿的** ——
  新加的 `length_difference_survives_any_multiple_of_256` 里专门断言了「这个 pad 必须真的让
  旧实现截断成 0」，防止用例又压不到边界。
  <br>🔴 **上游一个整数能让我们分配数百 GB**：`sse.rs` 的 Chat 增量累积是
  `while self.tool_calls.len() <= idx { push((String,String,String)) }`，而 `idx` 直接来自
  上游响应的 `tool_calls[].index`。上游发 `{"index": 4294967295}` → 40 亿个三元组
  （每个 ≥72 字节）→ 进程被 OOM 杀掉。**用户接的是第三方中转站，那正是这条链路上不可信的
  一方**，而本仓在别处已对上游做过同类防护（`TAIL_WINDOW_BYTES` / `REQ_LOG_CAP`）。
  已收进 `upstream::tool_slot`（上限 256、越界**拒绝**而非钳制 —— 钳制会把不同 index 的增量
  挤进同一个槽，拼出参数错乱的工具调用，比丢一条增量糟得多；警告只发一次）。
  <br>**同文件另外 4 处 `idx` 不受影响**：`771/804/917/955` 用作 `HashMap`/`HashSet` 的**键**，
  单条目、无放大。判断依据是「用途」不是「来源」。
  <br>**全维度扫查结论**（生产段、剥注释）：`panic!/unreachable!` 3 处（1 处有前置分派、
  2 处在 golden 测试基建里）、`unsafe` 10 处（8 处 Windows 路径 API + 2 处 DPAPI，
  **`CryptProtectData`/`CryptUnprotectData` 的返回值都用 `?` 处理了**，失败时提前返回、
  不会走到 `from_raw_parts` 读野指针 —— 无缺陷）、窄化 `as` 33 处（除上面两条外均有
  `clamp`/`min`/`saturating_*` 守着）、常量下标 13 处（`workdirs.rs` 有 `len() >= 3` 短路、
  `service.rs` 有 `issues.is_empty()` 早退、`tray_icon.rs` 是 RGBA chunk —— 全部安全）。
  <br>🔴 **我这一轮两次栽在自写脚本上，都值得记**：① 一次性扫查脚本自写测试段判据，
  被 `codex.rs` 里那条源码级判据的**字符串字面量**污染（详见上一段）；② 想用
  `node -e` 加正则 `replace(/mod tests \{\n/, …)` 把一段测试挪进 `mod tests`，
  **匹配到了错误位置、把 `upstream/mod.rs` 整个改坏**（幸好它是 tracked 的，
  `git checkout` 恢复后用 Edit 重做）。**改大文件一律用精确字符串匹配的编辑工具，
  别用正则 replace** —— 它没有唯一性检查，出错时是静默的。
  <br>当前基线 **910 passed / 0 failed / 5 ignored**（连跑 2 次），累计 **36 条注入**全部有结论；
  clippy 干净、`npm run gates` 全绿、零棘轮抬高（`sse.rs` 两处都是一行换一行）。
  <br>**收尾把两项漏账补上（同日）**：
  <br>① **前端也做了同等的模式扫查**（64 个源文件，剥注释）：`as any` / `as unknown as`
  **0 处**、`dangerouslySetInnerHTML`/`innerHTML=`/`eval` **0 处**、
  `localStorage`/`sessionStorage` **0 处**（不往浏览器存任何东西）。9 处 `[0]` 下标与 2 处
  非空断言**逐个核过守卫，全部安全** —— `CategoryPage.tsx:372` 那处一度被我判成缺陷，
  实际上函数第一行就有 `if (enabledKeys.length < 2) return []`（我漏看了）。
  <br>📌 **建议（未做）**：`tsconfig.json` 有 `strict: true` 但没开
  `noUncheckedIndexedAccess`，所以 `arr[0]` 在类型上被当成 `T` 而非 `T | undefined` ——
  全仓那 9 处守卫全靠人工。开它能让编译器保证，代价是会冒出大量新报错要逐处处理。
  <br>② **`proxy.rs` 那两处 `expect("…必然已收集")` 复核结论：不是缺陷。**
  `tool_sets` 是 `sse_dir.map(|_| …)` 出来的，`Option::map` 的语义**已经保证**
  「`sse_dir` 是 Some ⟹ `tool_sets` 是 Some」；`resp_tool_sets` 同理由
  `(downstream != key.protocol).then(…)` 派生，与用它的分支条件是同一个判断。
  Rust 只是不知道两个 `Option` 的关联，所以今天**不会** panic。
  <br>风险在「日后有人改掉派生方式」。用类型绑成 `Option<(dir, sets)>` 能让编译器保证，
  但那是重构、`proxy.rs` 余量为 0、且不该紧挨着一次未做的真机验证做（同 docs/15 那四项
  「刻意未做」的理由）。改用零成本的机械判据钉住**来源**：
  `the_two_sse_invariants_must_stay_derived_not_assumed`，改掉派生方式就变红（已注入验证）。
  <br>当前基线 **911 passed / 0 failed / 5 ignored**（连跑 2 次），累计 **37 条注入**全部有结论。
  <br>**`noUncheckedIndexedAccess` 实测过了，结论是「刻意不开」（2026-08-28）**：
  临时打开跑 `tsc`，**45 处报错 / 13 个文件**（测试 15 + `mockData` 10 + 生产代码 20）。
  逐处核过 —— **没有一个是真 bug**，全部是「运行时有守卫或数学保证、类型系统看不出」：
  模运算下标（`FALLBACK_COLORS[h % len]`、`THEME_ORDER[(i+1) % len]`，即使 `indexOf` 返 -1 也落 0）、
  正则匹配成功后的捕获组（`m[1]`）、`Record<联合类型, T>` 索引、以及前置的
  `length < 2 → return` / `filter(models.length > 0)` / `if (!trimmed) return "?"`。
  <br>不开的理由：零当前缺陷，而 45 处里大半只能加 `!` —— **那是把编译器保证换回人工保证**，
  没有收益；测试与 `mockData` 占 25 处纯噪音。它属于 docs/15 那类「大 diff、零用户可感收益」。
  <br>**但顺带修了它指出的一处真实写法问题**：`CommandPalette.tsx` 里
  `keyResults[i].status === "fulfilled" ? keyResults[i].value : []` —— **两次索引在 TS 看来是
  两个不同的表达式**，类型收窄不生效，`.value` 在联合类型 `PromiseSettledResult` 上压根不存在
  （开了选项后报 TS2339，不是下标问题）。运行时没问题，但同一个函数里**下面那段已经是
  正确写法**（`const r = proxyResults[i]` 再判 status），两种写法并存迟早被抄错的那一种带走。
  已统一成局部变量形式。

- **流式「静默超时」已实现（2026-08-30）**：此前只有整体超时（`client::key_timeout`），
  管不住这一种形态 —— **上游先回 200、SSE 流开起来，然后中途停住不再吐字节**。连接还活着、
  没有错误，于是我们干等到总超时或对端网关掐断。用户 08-29 的日志里就是一条
  `Anthropic HTTP 524`、耗时 **259 秒**，那 259 秒里我们既没切 Key 也没告诉用户任何事。
  实现在 [`stream_idle.rs`](src-tauri/src/upstream/stream_idle.rs)（挂 `upstream` 下），
  抄的是 cc-switch 那张表里的第二档「流式静默超时 180s，数据块之间的最大间隔」。
  <br>🔴 **超时了必须注入一个 SSE `error` 事件，不能直接结束流**：直接 `return None`
  下游看到的是「流正常结束」→ `log_success` 坐实成功、清 `fail_count`、解除短路窗口，
  也就是**把一次失败静默记成成功**。注入之后两条现成路径同时接管
  （`sse_stream_errored` 认出它 → `record_live_failure`；客户端本就要处理 Anthropic 的
  `error` 事件）。这个模块因此**零新增契约** —— 它把「静默卡死」翻译成一种系统里
  已经会正确处理的失败。
  <br>⚠️ **那句文案只在同协议 Anthropic 直通时到得了用户眼前**：跨协议走 `SseTranslator`，
  而翻译器认不出这条 error、会整个丢掉，此时注入只承担「让流末判成失败」那一半
  （熔断记账仍正确），下游看到的是「流意外结束」。上游返非 SSE（少数中转站对流式回 JSON）
  或带 gzip 时同理。两种情形下响应体本来就已截断，故危害限于「提示失效」。
  **模块头写明了这条边界** —— 第一版声称「客户端会看到一句明确的报错」，那是过度承诺。
  <br>**记账口径刻意按 Key 级罚**（`record_live_failure`），而上游自己回 502/524 是**不罚**的。
  同一场网关故障谁先到就决定罚不罚 —— 取舍理由：200 之后首字节已发出、已无故障转移余地，
  熔断是此时唯一的保护。代价是链路慢的 Key 连撞三次（每次 180s）会被停 60s。
  <br>**180s 不做成可配、也不给禁用开关**：cc-switch 那张表分首字节（90s）与静默（180s）
  两档并允许填 0 禁用，我们**合并成这一个**（首字节也吃它）。理由是这个数字要么远大于
  正常间隔（没人需要调），要么调小了会误杀长思考。
  <br>3 条测试，含一条**源码级接线判据**（`both_streaming_exits_must_go_through_the_idle_guard`，
  要求 `guard_stream_idle(resp.bytes_stream())` 恰好出现 **2** 次 —— 同协议直通与跨协议翻译
  两条流式出口都得套上）。这是本仓第 9 次盯同一类接线盲区。
  <br>⚠️ 顺手修掉一条**自己写的恒真断言**：`assert!(text.contains("50") || text.contains('0'))`
  —— 50ms 超时下 `as_secs()` 为 0，而任何十进制里都可能有 0，那条 `||` 恒成立。
  已改为断言真实秒数。**「随便含个数字就算过」不是判据。**

- **扩展思考签名整流已实现（2026-08-30）**：`THINKING_SIGNATURE_INVALID` 的成因定性
  （故障转移的固有代价）一直是对的，但当时只考虑了「换不换 Key」这一个维度，给出的三条出路
  全是让**用户**动手。cc-switch 的 `thinking_rectifier.rs` 走的是第三条：**把验不过的那部分
  从请求里摘掉再试**。实现在
  [`thinking_rectify.rs`](src-tauri/src/upstream/thinking_rectify.rs)。
  <br>它还揭示了一个我们完全没覆盖的情形：**有些第三方渠道压根不接受 `signature` 字段**
  （报 `extra inputs are not permitted`）。三个场景各对应一类真实上游，判据是大小写无关的
  子串匹配（这些文案由各家上游自己拼，只有 Anthropic 给了机器码），脆但失效方向是**退回现状**。
  <br>**落点不是「同一个 Key 重打一次」**，而是就地改 `req_json` 让后续候选受益 ——
  `proxy.rs` 的候选循环把它借给每个候选（`Cow::Borrowed`，只在最后一个才 `take`），
  所以整流是**一行接线**，不用在流式与非流式两条路径里各插一段重试。
  <br>🔴 **那一行挂在候选循环的共享前段，不挂进失败分支**：失败分支有**三条**
  （流式非 2xx / 非流式非 2xx / 连接层），第一版只挂了流式那条 →
  `stream:false` 的客户端完全得不到自愈，而那是静默的。判据因此**钉住位置**而不只钉「调了」
  （`the_rectifier_must_be_wired_into_the_shared_prologue`：调用必须排在
  `if wants_stream && can_stream(key) {` 之前，且只有一处）。第 10 次同类接线盲区。
  <br>🔴 **三条「修一个 400 换来另一个 400」的坑，全都必须一起处理**（都在
  `strip_thinking_blocks` 的函数文档里，各有测试 + 注入验证）：
  ① **摘干净了就必须把顶层 `thinking` 一起关掉** —— 留着 `thinking:{type:"enabled"}` 换来
  `Expected \`thinking\` or \`redacted_thinking\`, but found \`text\``（续接工具调用的
  assistant 消息必须以思考块开头）；② **留下的思考块不许摘它的 `signature`** ——
  那个字段在思考块里是**必填**的，摘掉换来 `…signature: Field required`；
  ③ **还剩块时不许关顶层 `thinking`** ——「关着思考却带着思考块」是我们没取证的组合，
  不拿真实上游试。这三条错法的共同特征是**换来的那条错误不含 `signature` 字样**，
  既不命中本模块判据、也不命中 `annotate_known_upstream_error` → 用户拿到一句零说明的英文，
  **比整流之前更糟**（之前至少有三条出路的提示）。
  <br>⚠️ 第一版就同时踩了 ① 和 ②：②尤其讽刺 —— 模块头专门写了「删完会空的消息整条不动，
  免得把一个 400 换成另一个 400」这条边界，而**同一个函数的第二个循环无条件摘 signature、
  把这条边界自己击穿了**。原有那条测试的夹具里恰好没给 signature，所以一直是绿的。
  <br>**已知限制（两条，写在模块头免得被当 bug 重查）**：只有一个候选时不会自愈；
  「思考块独占整条 assistant 消息」这一形态仍不自愈（见 ②③）。
  <br>事件落 `failover` 而非 `config`：这是「为什么第一条 400、第二条却好了」的唯一解释，
  排障的人在「故障转移」分组里找它，落进「系统」组等于藏起来。
  <br>⚠️ `rectify_on_signature_error` 本身**曾零覆盖** —— 把落事件那 8 行整段删掉 5 条测试全绿。
  已补一条同时钉住「429 不许触发整流（否则每次上游报错都白丢一轮思考上下文）」与
  「命中时必须留痕、且 kind 是 failover」。**6 条注入全部验证变红。**

- **`allow_in_aggregate`（「允许大脑聚合使用」）已实现（2026-08-30）**：`enabled` 管
  「进不进故障转移池」，而**大脑聚合不走故障转移**（按 `keyId::model` 精确调用）。
  用户禁用一条 Key 常常**正是**因为它的模型名与主 Key 不重叠、进池会让故障转移 404 ——
  那条 Key 本身是好的、有额度的。新字段让它仍能当聚合的成员/决策者/汇总者。
  入口在 **Key 卡片**上（`KeyCard.tsx`，且只在该 Key 已禁用时渲染 —— 启用状态下多一个
  开关只会让人以为有从属关系）。`#[serde(default)]` = 老配置读进来保持原行为。
  <br>🔴 **本轮最重的一条缺陷：保存一次 Key 就把它清成 false。** `KeyEditor` 的
  `buildDraftKey()` 里没有这个字段，而保存走整份 upsert；更糟的是点一下「测试查询」
  （`:423`）也 upsert。用户勾好 → 聚合正常 → 之后为**任何**别的原因打开编辑器点保存，
  开关自己消失，下一轮聚合那位成员又被静默跳过，而他确信自己开过。方向上永不自愈。
  <br>已补 [tests/providerKeyDraftParity.test.ts](tests/providerKeyDraftParity.test.ts)
  做**双向**判据：从 `model.rs` 抽 `ProviderKey` 字段名，每个字段要么在 `buildDraftKey` 里、
  要么在 `upsert_key` 的「运行态沿用库里现值」清单里（那份清单也从 Rust 源码抽）。
  于是 Rust 加字段忘了同步前端 → 红；后端把某字段改成运行态沿用却没同步 → 红。
  另一条查「草稿里有 Rust 不认识的键」—— serde 默认忽略未知字段，**拼错一个键名不报错**，
  那个设置永远存不进去。⚠️ 判据第一版只认 `key: value` 形态，把 `vendor`/`protocol`/
  `models`/`icon` 四个 **ES 简写**字段误报成缺失。
  <br>🔴 **不要**改成在 `upsert_key` 的运行态清单里保它 —— 那个 checkbox 本身就是走
  `upsertKey` 写的，那样会把开关变成一个永远写不进去的 no-op，比现在更糟。
  <br>**四处「指错方向的提示」一起改掉**：`call_ref` 的报错、`gather_members` 的跳过事件、
  `mcp.rs` 聚合结果里那句「N 个成员因所属 Key 已停用而跳过」原先都只说「重新启用」——
  而重新启用会让这条 Key 回到故障转移池、把当初禁用它的那个 404 带回主链路，
  **等于把用户指去做一个已知有害的操作**，而他手里有一个代价为零的选项。
  第四处是 BrainPage 的「一键快速配置」：口径只认 `enabled`，于是「全部 Key 已禁用 +
  已勾选允许聚合」（这个开关设想的典型用法）下它报「没有可用的 Key、请先启用」，
  而手动逐条添加完全可用。
  <br>⚠️ **我第一版把出路写成「在 Key 编辑器里打开」—— 那里根本没有这个开关。**
  已补 [tests/aggregateDisabledKeyHint.test.ts](tests/aggregateDisabledKeyHint.test.ts)：
  **双向**判据（开关搬到哪个界面，文案就必须说哪个界面），并覆盖上面三条 Rust 文案。
  <br>🔴 **那条判据自己踩了「判对了维度」这一条**：第一版按「文件里提到 `allowInAggregate`」
  判宿主，而修 KeyEditor 那个缺陷**必须**在它里面加一行纯透传 → 判据会翻脸要求文案写
  「编辑器」，**催着人把用户送进空房间**。已改为要求同一行上既有字段、又有控件绑定形态。
  <br>余额自动查询的口径也改成 `enabled || allowInAggregate`：那样的 Key 正在被聚合真实调用、
  正在烧额度，而余额显示存在的全部意义就是别让用户看着一个过期数字。
  **健康探测仍只对 `enabled` 发**（后端口径，本轮不动）→ 这类 Key 健康状态停在「未知」，
  已知的不对称，写在代码注释里。诊断报告的 Key 摘要行加了「允许聚合=」那一位 ——
  否则「一条显示已禁用的 Key 为什么在消耗额度」这个问题，摘要行给的答案是「它是禁用的」。
  <br>**测试**：整个新语义原先**零覆盖**（把判据改回裸 `!key.enabled` 全套 926 条全绿）。
  已补一条行为用例（`call_ref` 两侧 + 报错文案）与一条源码级判据
  （两道门必须同口径、且只有两处）。4 条注入全部变红。

- **MCP stdio 这一跳补上可观测性（2026-08-30）**：桌面端与 Codex 的 MCP 走 stdio 子进程
  （`--mcp-stdio` + `--mcp-category=<分类>`），而这一跳此前**零可观测性** ——
  主应用记「我返回了结果」，Codex 记「我收到空」，中间这个进程什么都不说。
  08-29 那次排查（三次调 `synaroute_ai` 都返回空）就卡在这里：超时、MCP 注册、
  `content` 为空三种假设逐一排除后，剩下的候选全在本进程内，而现有日志一条都覆盖不到。
  <br>🔴 **`flush` 的错误此前是 `let _ =` 吞掉的**。`write_all` 只保证进了缓冲区，
  **真正让对方看见的是 flush** —— 吞掉它的失效形态正是「我们以为发出去了、对方什么也没收到」，
  也就是那次症状的候选根因之一。现在失败即留痕并退出循环（管道已不可用，继续读只会攒出
  更多无人收的响应）。`write_all` 失败也单独留痕：不然两者在日志里无从分辨。
  <br>诊断日志走 **exe 同级 `logs/mcp-stdio.log`**（不经 `Store` —— 子进程被 MSIX 客户端
  拉起会继承包身份，读 `%APPDATA%` 被虚拟化）。三条刻意行为：单独一个文件（`*.jsonl`
  由主应用写线程独占并维护滚动分片的体积记账，第二个追加者会把那份记账搞乱）、
  超过 1 MB 整份重写（这个文件名 `cleanup_old_logs_in` 解析不出日期 → **永不被保留期清理**，
  不自己设上限就是无界增长）、**绝不记 prompt / 响应正文**（正文已在主应用 trace 里，
  那里有脱敏与体积上限；这个文件落在 exe 同级、不受保留期管、用户会直接贴出来）。
  <br>🔴 **macOS 必须另走一支**，理由与 `mcp_port_file_path` 一字不差：`current_exe()` 在
  `SynaRoute.app/Contents/MacOS/` 下，写进去会被 updater 的整包替换清掉、让 codesign 的
  sealed resources 校验失败、在只读卷上直接写失败。第一版照搬了 exe 同级 ——
  **两个方向都静默**（mac 上进包内或写不出；Windows 装在 Program Files 且同级不可写时
  一行都不写），而排障者按文档以为「这一跳已经有日志了」，去找一个永远不存在的文件。
  <br>**记了什么**：`start caller=…`（进程启动就一行 —— 没有它，「文件是空的」在
  「子进程没被拉起 / 客户端一个字节都没发 / 目录不可写 / 握手那行 JSON 没解析成」
  四种成因间完全无法区分，而那正是 08-29 卡住的形态）、`recv method=…` 与 `sent bytes=…`
  配成一对（两者时间差把「主循环严格串行、一次 tools/call 期间不读 stdin」暴露出来）、
  `forward ok/err` 带耗时、非法 JSON 那条 continue（**只记长度不记内容**）。
  <br>**刻意去掉了 `result_bytes`**：它为记一个长度把整个结果再序列化一遍，而序列化失败会
  显示成 `0` —— 与「返回空」这个正在查的症状撞车。长度统一由 `sent` 那行给（真正写出去的字节数）。
  <br>🔴 **可观测性到不了排障者手上就等于没有**：这个文件此前全仓只出现在写入点一处 ——
  诊断报告不打、docs 不提、UI 不提，而报告里那行「日志目录」在用户改过 `logDir` 时指向别处。
  已在 `diagnostics.rs` 打出完整路径 + 字节数（只在文件存在时打），并有源码级判据钉住这条接线。
  <br>⚠️ **「诊断行绝不带正文」那条判据第一版按行扫，而文件里唯一的多行 `diag` 调用整个逃出了
  扫描范围**（注入实测仍绿）。已改为按「从 `diag(` 扫到分号」取整段，并加一条正向断言
  「必须扫到 ≥6 处调用」——否则调用形态一变，判据会静默退化成什么都没查。
  <br>同一条判据里加了 `!println!` / `!print!`：**stdout 是 JSON-RPC 协议信道**，
  往里写一个字节就会让 MCP「握不上手 / 工具是空壳」，而这类症状最难归因到一句调试打印上；
  而且本模式下 tracing **没有 subscriber**（stdio 早退排在 tracing init 之前），
  `warn!` 是空操作 —— 想在这里排障只能用 `diag`。3 条注入全部变红。
  <br>📌 **主循环严格串行这条已部分闭环**（详见本文档「那四项」②）：一次 `tools/call` 期间
  （最长 600s）完全不读 stdin，于是客户端 keepalive 的 ping 得不到回应 → 认为 MCP server
  已死 → 断开或杀子进程。现在 **`ping` 会被即时回答**（读隔离进独立任务，只在 cancel-safe 的
  `recv` 上 select；`read_line` 不是 cancel-safe，直接 select 它会丢半行、把 JSON-RPC 流撕开）。
  **仍未做的是真正的并发 `tools/call`**：要给 stdout 加一把 mutex，且得先取证客户端容不容得下
  乱序响应。新加的 `recv`/`sent` 时间差正是为了先把它定性。

- **本轮收尾审查（2026-08-30）另修出 8 条，逐条记判据**：
  - 🔴 **流式请求在流内失败后，日志页那一行仍然显示「成功」**（本轮唯一一条「排障时看到的是
    假现场」，而且它比静默超时更广 —— 任何流内 error 都这样，Anthropic 过载中途发 error
    是最常见形态）。流式的日志行在**拿到 200 响应头那一刻**就写下（`log_success`，kind
    `route` → 日志页绿色「路由」组），延迟记的是到响应头的耗时；流末虽然按
    `sse_stream_errored` 把**健康记账**纠正成失败，那一行**没人回头改**
    （`backfill_usage_for_collapsed_event` 只补 token 用量）。于是用户在客户端看到报错、
    回到日志页看到「成功 · 200 · 1.2s」，而它真实卡了 180 秒 —— 排障者据此判定
    「代理这边没问题」。前两次失败连系统通知都没有（要攒到熔断阈值才弹）。
    <br>**刻意不去改那一行**：`*.jsonl` 已经把「成功」那行写出去了，改内存副本会造出
    「界面说失败、文件说成功」两个平行事实（MSIX 那次惨案上吃够了平行宇宙）。
    那一行本身**不是假话**（上游确实回了 200 并开了流），缺的是「后来怎么了」。
    故**追加**一条 `error` 级可折叠事件（→ 红色「错误」组），两行合起来才是完整时间线。
    <br>收在 `health::record_stream_end`：两条流末路径（同协议直通 / 跨协议翻译）原先各写
    一遍「二选一」，改成都调它 —— 各写一遍必然漏掉一条（第 11 次同类接线盲区）。
    判据钉住 `record_stream_end(` 恰好 **2** 处，且生产段里 `record_live_success(` 只剩 **1** 处
    （非流式成功分支）—— 后者同时把那条历史缺陷「拿到 2xx 就同步记成功→该 Key 永不熔断」
    变成机械的。**`proxy.rs` 反而省出 4 行**（5 行二选一收成 1 行调用），棘轮零抬高。
    <br>📌 **副产品**：原先列为「刻意未做」的「静默超时时在应用侧再落一条事件」**已由此顺带闭环** ——
    静默超时注入的就是一条 SSE `error` 事件，`sse_stream_errored` 认得它（有测试钉住），
    于是它自然走到这条新事件上，不需要给 `stream_idle::guard` 传 `&Arc<Store>`。
    ⚠️ 已知边界：事件文案**不区分**「上游自己发的 error」与「我们判定的静默卡死」
    （两者处置不同：等/换 Key vs 查网络与中转网关）。要分辨看客户端收到的那句错误文案，
    或 `logs/*.jsonl` 里的原始尾窗。
  - 🔴 **`[1025, 2047]` 这段 max_tokens 静默不开思考**：`effort_to_thinking_budget` 的门槛
    `max_tokens < 2048` 不是官方约束，而是从「`cap = max_tokens/2` 之后不低于 1024」
    反推出来的**实现细节**。Anthropic 的硬约束只有 `budget_tokens >= 1024` 且 `< max_tokens`。
    旧门槛的失效形态最忌讳：用户选了 `high`，请求正常返回、行为毫无变化，日志里零线索。
    改后最坏是回答被截断，而截断**可见**（`was_truncated`）—— 同「最大单次输出」那条反转：
    **静默错比响亮错更糟**。⚠️ 已知边界：流式直通下 `was_truncated` 恒为 None，
    那种情形只能靠客户端看 `stop_reason`。
  - 🔴 **`.gitattributes` 没管 `.md`，「20903 字节逐字节副本」在下一次 clone 就不成立**：
    本机 `core.autocrlf=true`，而 `codex_base_instructions.md`（内嵌的官方 `prompt.md`，
    Apache-2.0）没有任何 attribute → 提交后新克隆得到 **CRLF = 21178 字节**，
    `THIRD_PARTY_NOTICES.md` 里那个可核对的字节数当场变成假话，`include_str!` 嵌进二进制的
    也不再是原文。已加 `-text`（不是 `text eol=lf`：这份文件的价值全在「一个字节都不改」），
    并把断言从 `tpl.len() > 1000` 换成 `assert_eq!(…, 20903)`。同 `.gitattributes` 里
    那句注释记的 SSE 夹具事故是**同一个坑**。
  - 🔴 **「还原时删掉我们凭空造的目录文件」这半没有任何判据**：注入（`restore_side_files`
    里不再调 `restore_one`）后 **922 条全绿、clippy 也干净**；另一种更粗的注入（`tools.rs`
    那行退回旧写法）只被 `dead_code` 挡住，而那道门对「函数还在被调、里面那半被改坏」完全无效。
    残留是**惰性**的：指针随 `config.toml` 的 `.bak` 一起消失，文件不报错、永不自愈 ——
    用户 `.codex` 目录里从此多一份约 190 KB 的死文件。已加源码级判据（两侧各一条）。
  - 🔴 **两条写着 🔴 的字段纪律没有机械判据**：`include_apps_usage_instructions`
    在 `ModelInfo` 里是 `#[serde(default = "default_true")]`（**省略即变成 true**，
    悄悄打开一个 fallback 下关着的开关），`truncation_policy` 的 mode 必须是 **bytes** 不是
    tokens（抄错这一个键会改变工具输出的截断行为）。注入实测：同时删一行 + 改一个值，
    **922 条全绿** —— `REQUIRED_KEYS` 不含前者，而它含的后者只按**存在性**检查、不看值。
    正是「判据存在 ≠ 判对了维度」。已把前者列进 `REQUIRED_KEYS`（`validate` 也随之拦住），
    并对两者各加一条**值**断言。
  - 🔴 **Key 级熔断在应用里完全不可见**：`record_live_failure` 那句注释写着
    「发系统通知 **+ 记一条告警事件**」，而代码只做了前半。系统通知可能被免打扰/焦点助手静音，
    此时这次熔断**一点痕迹都没有**；而模型级锁定那一层一直有事件 —— 两层可见性不对称。
    已补一条 `warning` 级可折叠事件（折叠键按 Key，反复进出熔断只占一行带 ×N）。
    ⚠️ 注入时踩了个坑：第一版脚本按「文件里第一个 `append_event_collapsible`」下刀，
    删的是**模型锁**那条，红的是别的用例 —— 换成按 `"warning"` 定位才验到。
  - **用户可见文案与代码分叉两处**：① `annotate_known_upstream_error` 返回给客户端的说明
    仍写着「SynaRoute 不改写思考块 —— 转发时它是原样透传的」，而本轮起我们就是在改写它 ——
    同一次故障里日志页说「已自动摘除思考块」、错误说明说「我们不改写」，用户据此排除了
    「代理动过请求」这个方向，而那恰好是真相。顺带把判据加了一支
    `redacted_thinking`（整流没覆盖的后继形态不含 `signature` 字样，漏了就零说明）。
    ② 「工具配置预览」对用户说「Codex：**只写** ~/.codex/config.toml……**不写 auth.json**」，
    而本轮新增了一个凭空创建的文件、`files` 列表也不含它；而且「不写 auth.json」本来就与
    `apply_auth_at` 矛盾（无凭据/OAuth 过期两种形态下会整份覆盖并备份）。
    预览面板是用户核对「SynaRoute 动了我哪些文件」的**唯一**界面。已如实改写并补上那一条
    `files` 条目 —— **刻意不给正文**（目录约 190 KB = 9 条 × 20 KB 提示词，
    塞进每次预览的 IPC 载荷毫无价值），只给条目数与字节数。
  - **三处过时注释按事实收窄**：`can_build` 把「多 Key 交集为空」列为空列表成因，
    而 `discoverable_models` 在交集为空时**刻意回退主 Key 的超集**、永不返回空
    （代价随之而来且是已知的：目录里可能有备用 Key 服务不了的条目）；
    <br>🔴 **勘误（2026-08-31）**：那个「交集 + 空则回退主 Key」的口径**已经不存在了** ——
    `discoverable_models` 现在取**并集**、实现搬进了 `model_pool.rs`，而那条已知代价
    （「转移到那条时会 404」）正是本轮修掉的东西。见本文档「对外模型清单改并集」那条。
    照这句话去改代码的人会找不到那个 `split_first`。
    `tools::apply` / `service::apply_tool_config` 仍写「`keys` 仅桌面端用到」
    「Codex 取首个写顶层 `model`」，而本轮起 `keys` 决定 Codex 的
    `supported_reasoning_levels`（**传空切片 = 档位选择器悄悄消失**）、`models` 整份进目录、
    顶层 `model` 只在缺失/不可服务时才写；`i18n.test.ts` 的文档头声称「两条结构性判据」，
    而第二条（JSX 不得硬编码中文）**全仓没有任何实现** —— 读到「有判据」的人就不会再自己查。
  - **三处「Codex 现在会自己发」带来的界面撒谎**：本轮起 Codex 会自己下发模型名与思考档位，
    于是状态条切模型的 toast 仍写「即时生效」是错的（托盘那半已改成「新会话生效」、
    状态条这半漏了 —— `get_default_model` 在**每次 session 初始化**时读 `config.toml`）；
    推理强度那个控件在 Anthropic/Responses Key 池上退成**兜底**，而 hint 还告诉用户
    「Codex 那边没有效果，在此配才生效」—— 方向完全相反的指路。已把 zh/en 共 12 处文案
    与 `inject_default_effort` 的注释一起改准。
  <br>📌 **那四项「刻意未做」已全部做完（2026-08-30 同日）**，逐条记结论 ——
  其中②的**范围被刻意收窄**，别当成没做完：
  - **① 跨协议流内 error 翻译**（[`sse_error.rs`](src-tauri/src/upstream/sse_error.rs)，
    `#[path]` 挂 `sse.rs` 下，理由同 `lan_guard`：`sse.rs` 冻结在 1247、余量为 0）。
    洞比原描述大：`SseTranslator` 的六个方向函数**没有一个读 `error`**，于是跨协议流式下
    上游 200 之后在流内报错 → 错误被丢掉 → `finish()` 照常冲刷 `response.completed` /
    `message_stop` → **下游拿到一条「成功完成的空回答」**。健康记账那一半早修过了
    （`record_health` 用原始尾窗判错），**给下游的呈现**一直没修。
    <br>🔴 **落在 `process_line` 而不是流末**：终止性错误一到就该转给下游，客户端才能立刻停；
    而流末那条路（`finish()`）**只在正常终止时走到**，连接被对端掐断时压根不执行。
    <br>🔴 **发了错误必须抑制随后的收尾事件**，否则下游先收到「失败」再收到
    `response.completed`，两条自相矛盾而客户端多半以后者为准 —— 又变回「成功的空回答」。
    **不新增字段**：`started` 已经是那个闩（两个收尾函数开头都是 `if !self.started { return 空 }`）。
    Chat 下游刻意例外 —— OpenAI 的约定是 `data: {"error":…}` 之后仍发 `[DONE]`。
    <br>顺带闭环了 `stream_idle` 的已知限制：它注入的就是一条 Anthropic 形态的 error 事件，
    走的正是这条新路径。**那个模块头里「跨协议下这句文案到不了用户眼前」已按事实改写** ——
    留着就是本仓最在意的过时注释。仍到不了的只剩「上游返的压根不是 SSE」（gzip / 少数中转站
    对流式请求回 JSON），而那时响应体本来就已截断。6 条测试，含源码级
    `process_line_must_check_for_errors_before_dispatching`。
  - **② stdio 转发期间不再无视 stdin**（`mcp/stdio.rs`）。原计划写的是「主循环改成
    per-request spawn」，实际**刻意只做了 ping**：
    <br>🔴 **`read_line` 不是 cancel-safe** —— 在主循环里直接 `select!` 一个 `read_line`，
    转发先完成时那个 future 被 drop，**已经读进缓冲的半行就丢了**，而丢半行等于把 JSON-RPC
    流撕开（此后每一行都解析失败，表现是「工具突然全坏」）。故把「读」隔离进独立任务，
    只在 cancel-safe 的 `mpsc::Receiver::recv` 上 select，容量 64 兼作背压。
    <br>🔴 **只放 `ping` 抢先回答，其余一律排队**：让两个 `tools/call` 并发是另一件事
    （两轮聚合同时烧额度、响应还会乱序而客户端未必容得下），而 `ping` 是纯本地静态回答、
    零副作用。原先主循环在这里一动不动最长 **600s**，客户端 keepalive 得不到回应 →
    认为 MCP server 已死 → 断开或杀子进程，用户看到的正是「工具不可用 / 返回空」。
    <br>**原计划挂的那个前提（「先验证客户端在 tool 调用进行中是否真的发 ping 且带超时」）
    是被取舍掉的、不是忘了**：客户端不发 ping 时即时回 ping 的成本为零，而不回的代价是 600s
    静默 —— 代价不对称，那就直接做安全的那一半。
    <br>两个坑写在代码里：`pending` 队列**先消化再取新的**（否则转发期间攒下的请求被后到的插队）；
    stdin 关了必须置 `stdin_open = false`，否则 `recv` 立刻再返 None → **忙等**。
  - **③ 状态条并列回显 Codex 自己的 `model`**（`codex_catalog::current_config_model`
    + `get_codex_config_model`，命令放在 `codex_catalog.rs` 而不是 `lib.rs` —— 余量为 0）。
    **不是把下拉改成显示真实值，而是把两个值并列摆出来**（且**只在两者不同时**才多出那一格
    —— 相同时它是纯噪音，不同时它才是「谁在生效」的答案）：下拉是**兜底**（`active_models`），
    而 Codex 会把用户在 `/model` 里的选择写回 `config.toml`、`model_choice::pick` 对 Codex
    又**优先尊重客户端发来的可服务名字**。只显示一个，在「这里选 b、Codex 里改成 a」
    这个完全正常的序列之后必然说谎。函数**只读**；`None` 的四种情形（取不到路径 / 读不出 /
    不是我们接入的 config / 没有 `model` 键）都不报错 —— 最常见的一种是「用户根本没接入 Codex」。
  - **④ 「允许大脑聚合使用」改走专用 IPC**（[`key_flags.rs`](src-tauri/src/key_flags.rs)，
    `#[path]` 挂 **`store`** 下 —— `mutate_and_persist` 是 `crate::store` 私有的、只有子模块
    调得到；用它而不是裸 `self.persist()`（后者被棘轮计数，且让内存领先磁盘）。
    <br>竞态本身**可自愈**（下次查余额重跑一遍探测链），真正的理由是**方向**：一位开关没道理
    携带 20+ 个陈旧字段，而下一个后端自管字段未必自愈。`upsert_key` 是整份替换、只沿用库里的
    `health` 与 `cached_balance`，于是点一下就把后端刚探测到的 `balance_query.url` 顶回旧值
    —— 那个字段正是「su2api 全查回 10000 USD」的修复所在。
    <br>🔴 **别改成把它加进 `upsert_key` 的运行态沿用清单**（上文那条 🔴）：checkbox 本身就是走
    `upsertKey` 写的，那样会让开关变成永远写不进去的 no-op。
    <br>Key 不存在返 `NotFound` 而**不是**静默成功：卡片可能握着一份已被删掉的 Key 的快照，
    静默成功的表现是「勾上了、刷新后自己弹回去」而用户拿不到任何线索。
    <br>Rust 侧**刻意保留了「对照的另一半」**：同一个用例里再用旧快照 `upsert_key` 一次、
    断言 url 被顶回 `""`。那是这个模块为什么存在的**可执行**证据，失败消息写明
    「这条变红意味着 `upsert_key` 现在保护了该字段，本模块的存在要重新讨论」。
    <br>`the_command_must_be_registered_in_the_handler_list` 用 `include_str!("lib.rs")` 钉住注册：
    策略门 `invoke-command-must-exist` 只查**正向**（前端调的名字在 Rust 有 `#[tauri::command]`），
    反向（写了命令却没进 `generate_handler!`）**只在用户点到那个 checkbox 时炸**。
    <br>跨语言那条 [tests/allowInAggregateWrite.test.ts](tests/allowInAggregateWrite.test.ts)
    是第 **12** 次盯同一类接线盲区：`key_flags.rs` 的两条行为用例**直调函数**，把 KeyCard 那行
    改回 `api.upsertKey({ ...k, allowInAggregate })` 它们照样全绿 —— 而那正是缺陷本体。
    判据先断言 checkbox 锚点还在（否则「没有 upsertKey」是空洞的绿），**边界也写明**：
    `KeyEditor` 保存整个 Key 照旧走 `upsertKey`（那本来就是整份替换的正当场合）。
    <br>**零棘轮抬高**：`store.rs`（2938）与 `lib.rs`（2074）余量都是 0，靠把既有两处
    `#[path]` 挂载的注释压成单行腾出，两个文件**净零**。5 条注入全部变红。
  <br>⚠️ **本轮两条新教训，都是「我自己的验证工具骗了我」**：
  <br>① **注入脚本自己踩了 CLAUDE.md 里记过的 `cp -p` 坑**：恢复时先
  `const now = new Date()` 再 `execSync`，然后 `utimesSync(file, now, now)` ——
  注入版的编译产物生成在那个时间戳**之后**，于是 cargo 判定源码未变、沿用了**注入版**的二进制。
  症状极具迷惑性：`a_vanished_key_is_reported_not_silently_accepted` 单独跑也红
  （`called Result::unwrap_err() on an Ok value`），而 grep 源码明明还是
  `None => Err(AppError::NotFound(...))`。`touch` 两个文件后 941 全绿。
  **为避开那个坑而写的脚本，把那个坑又引了回来** —— 时间戳只能往后拨，别往回对齐。
  <br>② **`| tail -1` 会把你正要拿来当证据的输出吃掉**：一次全量跑红了，而
  `for i in 1 2; do cargo test --lib 2>&1 | tail -1; done` 只打出
  `error: test failed, to rerun pass --lib` —— **用例名不可恢复**。此后 9 次全量全绿，
  且原样重跑那条命令**一个字都不打**、退出码 0。**你依赖其输出当证据的那次运行，不要接 `tail`。**
  <br>📌 **仍然刻意未做**（别当遗漏）：stdio 主循环真正的并发 `tools/call`
  —— 要给 stdout 加一把 mutex，且**得先取证客户端容不容得下乱序响应**；
  上面②新加的 `recv`/`sent` 时间差正是为定性它准备的。
  <br>当前基线：`cargo test --lib` **941 passed / 0 failed / 6 ignored**、
  `npm test` **143 passed / 20 文件**、clippy 干净、`tsc --noEmit` 干净、
  `npm run gates` 全绿、**零棘轮抬高**。


- **余额参与路由已实现（2026-08-30，docs/14 §21.1 B4 —— B 层至此清空）**：实现在
  [`balance_gate.rs`](src-tauri/src/balance_gate.rs)，`#[path]` 挂 **`health`** 下
  （`store.rs`/`lib.rs`/`proxy.rs` 三个"自然家"余量都是 0，而它与另两层弹性确实同族）。
  <br>它的作用**不是防止失败**（失败早已被故障转移兜住），而是**别等失败才知道**：
  欠费 Key 上游回 **429** 时 `TRANSIENT_4XX` 刻意不计熔断（那条规则是对的），
  代价是它永远留在候选池首位、**每个请求白耗一次往返**；回 402/403 则是连撞三次熔断 60s、
  放回来再撞三次 —— **周期性反复白打**。用熔断表达一个永不自愈的故障本身就是错的抽象。
  <br>🔴 **三条判据边界，每条对应一种误伤**（模块头有全文，各有测试 + 注入）：
  ① **只认「确定耗尽」，不设阈值** —— 跨厂商比绝对数字不可靠（Kimi 的 `available_balance`
  与 Novita 那个同名 camelCase 字段量纲都不同），百分比要 `total` 而上游给了才有；
  `remaining <= 0` 是唯一跨厂商成立的判据。② **查不到 ≠ 为零** —— `!ok`/`None`/`transient`
  一律 Unknown、不降级，与 `KeyCard` 那句「若写 `?? 0` 就会把『取不到』渲染成『余额 0』」
  同口径。③ **降级不剔除** —— 排序键 `(is_exhausted, priority)`，兜底那条路继承同一顺序；
  硬剔除会在余额数据本身错时把好 Key **完全屏蔽**（静默误伤），全判耗尽时更会让用户
  「一条都用不了」。
  <br>🔴 **数据源必须先搬后端，那是一半工作量**：余额此前**前端驱动**（唯一入口是 IPC，
  调用方只有 `KeyCard` 的 effect/轮询，而 `usePolling` 窗口不可见就停表），加上
  `cached_balance` 带 `#[serde(skip)]`（纯内存、重启即清空）—— 托盘常驻用户在请求到达时的
  余额认知**通常是空的**。现在 `check_all_categories` 每轮顺带调 `refresh_due`。
  <br>⚠️ **后台刷新刻意受三重约束**（它反转了一个刻意决定，不该反转得更多）：
  `KeyCard` 写着「窗口不可见时停表：余额查询打真实上游、消耗额度，最小化到托盘后还在后台
  烧额度是用户不会预期的」。故只在①该 Key 余额查询已启用 ②用户**已明确开启自动查询**
  （`auto_interval_min > 0`；`0` 的语义就是「不自动查」，后台替他查 = 界面撒谎 + 悄悄烧额度）
  ③该分类**代理正在跑**（不跑就不路由）三条同时成立时刷，周期用用户自己设的值
  （含 1 分钟下限与 90% 余量，同前端口径）。
  <br>📌 **由此而来的已知代价，写明免得当 bug 查**：**没开自动查询的用户，本闸门只在一次
  手动查询后的 TTL 内起作用。** 另一条路（后台无条件查）要违反用户的明确设置。
  <br>🔴 **实现中抓出一条自己写的判据顺序错误**：第一版把 `!r.ok → Unknown` 排在
  `is_valid == Some(false) → Exhausted` 之前，而 `balance.rs:525` 在「上游声明账号不可用**且**
  没给余额数字」时返回的正是 `failed(why)` + `is_valid = Some(false)`（即 `ok == false`）——
  **最可靠的那个信号**被当成「我们这侧查询失败」丢掉了。`BalanceResult` 的字段文档专门把
  `error`（我们这侧的失败）与 `is_valid`（上游明说号废了）分开过，判据不能再把它们混起来。
  <br>🔴 **主 Key 徽标口径刻意不受影响**：`enabled_keys_sorted` 是「用户配置的优先级顺序」
  这一事实的来源（徽标/托盘/状态条都用它），余额耗尽是**运行态**、不该改写配置视图 ——
  与熔断的处理完全一致（`candidates_for` 剔除熔断中的 Key，`enabled_keys_sorted` 不）。
  让徽标跟着余额跳的表现是「用户什么都没改，主 Key 自己换了一条」。有反向判据盯着。
  <br>**顺带把 170 行查询实现从 `lib.rs` 搬进本模块**（`query_and_record` 是唯一实现，
  IPC 命令与后台刷新都走它）：抄一份会让「事件 kind 分流 / 探测地址回写 / 缓存写入」
  三条各带踩坑记录的步骤裂成两份，并发去重集合也会裂开（故它改成模块内进程级 static，
  不再挂 `AppState` —— 后台刷新拿不到 `AppState`）。
  <br>耗尽落一条**可折叠 warning**（不落这层对用户完全不可见：候选顺序界面上压根没呈现），
  且**只在结论刚变化时落**；诊断报告 Key 摘要行加了「余额=」那一位。
  <br>**12 条测试、10 条注入全部变红**，含 4 条源码级接线判据（第 13 次同类盲区）。
  **零棘轮抬高，`lib.rs` 反而 2076 → 1907。**
  <br>⚠️ **注入 ⑧ 第一次仍绿**：判据写成「事件条数不变」，而那条事件**可折叠** ——
  同 collapse key 再 append 会折进原来那条（`repeat` 变 2），`len()` 恒为 1。已改为断言
  `repeat`。同那条教训：**注入不变红时先怀疑判据压根没压到那个维度。**
  <br>🔴 **B4 自己造出两处「界面/注释与代码分叉」，都已修** —— 这类由自己的改动带出来的分叉
  最容易漏，因为写的时候脑子里是新行为、旁边那段旧文字读起来也还通顺：
  ① **用户可见文案** `balance.intervalHint` 写着「窗口不可见时不查」，后台刷新之后那是**假的**
  （已改成如实说明，并把「0 = 余额也不参与路由」这个隐含依赖明说出来）；
  ② `KeyCard.tsx` 那条「最小化到托盘后还在后台烧额度是用户不会预期的」（已保留原意 +
  写明后端会为运行中的分类刷、且 `0` 仍是「一个字节都不发」的总开关）。
  <br>**顺带清掉 3 条死文案**（zh/en 共 6 行，`i18n.ts` 基线 1475 → **1469**）。
  🔴 其中 `health.down`（「● 不可用」）**不只是死键、留着有害**：HealthBadge 刻意改用了橙色的
  「● 探测不可达」+ 一句「仍会被路由」，注释原文是「避免用户以为这个 Key 已彻底停用」——
  把那个旧词留在字典里等于给下一个人留了一个**看起来正好合用**的错误文案。
  找死键照旧要先穷举**动态拼 key 的前缀**（当前 7 个），否则会误报 `t(\`前缀.${变量}\`)` 那类。
  <br>🔴 **全链路审查（docs/08 第 A6 轮）又从 B4 自己身上修出三条，两条是高风险**：
  <br>① **判据顺序错**（同上文那条，审查时才补的注入）；
  <br>② 🔴 **后台刷新搭错了车**：第一版挂在 `health::check_all_categories` 里，而那趟车
  ⓐ 在 `health_check_interval_secs == 0`（用户关掉定时探测）时整轮 `continue` ——
  余额刷新**跟着一起停**，而它依赖的是**另一个**设置（`auto_interval_min`），
  两个无关设置的隐式耦合且失效静默；ⓑ 周期被探测间隔牵着走（探测 3600s + 余额 5 分钟
  = 实际一小时才刷，用户设的数字静默失效）；ⓒ 整轮套 `timeout(period)`，余额查询吃掉探测
  预算后打出的是「**健康探测**一轮未完成」——一条指错方向的告警。
  **`lib.rs` 里 `flush_usage_if_dirty` 当初正是为 ⓐⓑ 同一理由才独立起了一趟线程**
  （注释原文「用量的丢失窗口不该被探测设置牵着走」）—— 同一个理由在这里同样成立，
  而我把它当成「现成的车」搭了上去。已改为 `balance_gate::spawn_background` 独立一趟、
  固定 60s 检查节奏（真正的查询周期仍由用户的 `auto_interval_min` 决定）。
  判据同时钉住**正反两面**：`lib.rs` 必须有那一行，`health.rs` **不许**再出现 `refresh_due(`。
  <br>③ 🔴 **事件环洪水**：后台每轮每条 Key 无条件落一条事件，而 `MAX_EVENTS` 只有 **500**
  且与路由/故障转移共用。**折叠救不了这里** —— `append_event_collapsible` 只合并**紧邻**的
  上一条，多条 Key 在同一轮里彼此穿插、跨轮压根挨不上。6 条 Key × 用户设的 1 分钟
  = 360 条/小时，一个多小时把整环冲干净（缺陷分类法第 7 类）。此前受「用户得开着那个分类页」
  天然限速，**改成后台刷新才让它成为可能** —— 这是「把一个前台动作搬到后台」时要专门想的一类
  后果。已加 `Trigger::{User,Background}`：后台只在**结论变化**时落，用户主动查时照旧每次落。
  <br>**教训**：搬一个动作到后台，要问的不只是「它还对不对」，而是**「它原先被什么天然限速，
  那个限速消失后谁会被淹」**。
  <br>顺带把 `query_key_balance` 这个 IPC 命令也搬进 `balance_gate`（同 `key_flags` /
  `codex_catalog` 的既有做法：命令跟着实现走），`lib.rs` 基线因此 1907 → **1895**。
- **「还有什么没做完」这一问查出 5 处文档/注释与代码分叉（2026-08-30 收尾）**。功能面没有新缺陷
  （FR 全绿、无 TODO/FIXME、前端无恒 `disabled` 控件、`AppSettings` 23 个字段里只有
  `upstreamRetryEnabled` 无 UI 且是刻意的），但**指路信息**有 5 处已经过期 ——
  本仓把这类算缺陷，因为照着它动手的人会做无用功或查错方向：
  - 🔴 **`proxy.rs` 流末那段注释指向一个已经做完的待办**：原文写「error 事件本身已被翻译器
    丢弃……更好的做法是翻成下游协议的 error 事件，需在 sse.rs 六个方向各加一条，属独立改动，
    见 docs 待办」。`sse_error.rs` 已经把那件事做了。已改写成这道门**今天**的真实作用：
    它刻意比 `sse_error` 的判据**更宽**（`saw_upstream_error` 用原始尾窗、认任何**非 null**
    的 `error` 字段；翻译器只认对象/字符串），差集里没有它就会退回「假成功」。
  - 🔴 **`sse_error` 模块头那句「Chat 下游仍发 `[DONE]`」在生产路径上不成立**：那是翻译器
    这一层的事实（`finish()` 对 Chat 无条件返回它），而 `proxy.rs` 上面那道更宽的门先
    `return None`、压根不调 `finish()`。**两者都不改**——门的价值（堵假成功）远大于一个
    终止符；改的是那句话，并在测试里写明「本断言守的是这一层不主动抑制它，不是用户一定收到」。
    这是「单元覆盖了组件 ≠ 覆盖了调用它的那条线」的**注释版**：组件说得对，链路把它废掉了。
  - 🔴 **`proxy.rs:1640` 写着「跨协议 SSE 翻译属已知限制」** —— 跨协议翻译早就有了
    （`SseTranslator` + 本轮的 `sse_error`），那句话会让人以为整条能力不存在。
  - 🔴 **「P2-1/P2-7/P2-8 + `AppSettings` 拆分刻意不做」是一次文档回归**：docs/15 第三批
    **2026-08-06 已全部补做**（标题原文「含原先『刻意不做』的四项」），docs/14 §12.4 也记对了；
    而 08-27 整理待办清单时又从更早的来源转述回「刻意不做」，于是 CLAUDE.md、docs/14 §21.3、
    **`ratchet.json` 的 `$rule`** 三处同时说着已经做完的事还没做。代码取证：`upstream/` 是
    18 个文件的目录（`upstream.rs` 单文件已不存在）、`service.rs` 在、`model.rs:34/:97`
    有 `CategoryMeta`+`meta()`、`:1910` 有 `UserPrefs`。**教训：「刻意不做」清单每次转述都必须
    重新对代码验一遍** —— 它比普通过时注释更贵，因为它的用途就是指挥别人不要动手/去动手。
  - **「17 个冻结文件」在四处文档里都是错的**（实际 **16** —— `mockData.ts` 抽出
    `mockData.events.ts` 后降到 819 行、已掉出 `frozen`）。同类还有 `i18n.ts` 的「241×2」
    （实际中英各 **621** 条）、`bridge.ts` 的「74 处」、`lib.rs` 的「79 个命令」。
    这些数字**判据自己都会打印**：`npm run ratchet` 报冻结条数、
    `invoke-command-must-exist` 报「78 个调用 / 83 个命令」。已把文档改成指向门而不是抄数字。
    <br>⚠️ **别用 `grep -c '#\[tauri::command\]'` 数命令**：它把注释里提到这个属性的行也算进去
    （`key_flags.rs` 测试段就有一处），实测比门多 1 个。门用的是「行首必须是该属性」+ 去重成
    `Set`，那才是对的口径。
- 🔴 **v0.1.43 的 `macOS check` 红了一条，成因是测试夹具的平台假设（2026-08-30）**：
  `codex_catalog::tests::pointer_is_ours_only_matches_our_own_file_name` 无条件断言
  `D:\somewhere\else\<CATALOG_FILE>` 是「我们的指针」，而 `Path::file_name()` 按**平台**语义
  切分 —— Windows 认 `\` 也认 `/`，**Unix 只认 `/`**。于是那串在 macOS 上被当成一个完整
  文件名 → 判否 → 红（**949 passed / 1 failed**，全套里就这一条）。
  <br>**为什么只有它红**：全仓有 30 处 Windows 风格路径夹具，其余都只当**不透明字符串**用
  （JSON 值 / 显示文案 / 脱敏输入），分隔符不参与判断；只有 `pointer_is_ours` 真去调了
  `file_name()`。改法是把那条断言加 `#[cfg(windows)]` + 补一条**平台无关**的裸文件名断言。
  <br>🔴 **刻意不把生产代码改成「Unix 上也把 `\` 当分隔符」**：反斜杠在 Unix 上是**合法的
  文件名字符**，那样一个真名叫 `weird\cc-switch-model-catalog.json` 的用户文件就会被我们
  认领并覆盖 —— 方向恰好是这个判据要防的那种（cc-switch #6087 抢用户指针）。
  **平台原生语义是对的，错的是那条夹具。**
  <br>⚠️ **Windows 侧一个门都抓不到它**：`Gates` 的 windows job 与 `Release` 的四平台构建
  都不在非 Windows 上跑 `cargo test`（`tauri-action` 只构建）。**`macos-check` 是唯一的
  非 Windows 验证者** —— 它红的时候别想着「本机是绿的所以没事」。
  <br>📌 产物**不受影响**：生产代码一个字节没动，故 v0.1.43 的包与签名无需重出。
- 🔴 **Codex 平台功能绕过 provider：占位符会被发给真实 OpenAI，而接入是完好的（2026-08-31）**：
  症状是一句 `Error running remote compact task: … 401 Incorrect API key provided:
  SEE-SYNA****OUTE …, url: https://api.openai.com/v1/responses`。
  <br>🔴 **归因先纠正一次（同日，值得单独记）：用户那次实报其实是漂移，不是本路径。**
  他随后补了一句「**每次对话都 401**」，而平台功能只影响压缩、正常对话照走代理 ——
  两者的分辨判据就这一句话。**我第一版归错了，因为在错的机器上取证**：报错来自**另一台**机器，
  而我核对的是**本机**的 `config.toml`（它确实完好、`drift_state` 判 `Intact`）。
  **用户报的现场，取证对象必须是那台机器** —— 本机的「完好」什么都不证明。
  同「判据存在 ≠ 判对了维度」那条，只是这次错的是**对象**而不是维度。
  <br>**下面这条路径仍然真实存在**（本机独立取证，与那次报错的归因无关）——
  它是那句 401 的**第二条**来源，不是那次的成因：
  <br>**成因：Codex 有一类「平台功能」压根不读 `model_provider`**，直接打 `api.openai.com`
  并取 auth.json 的凭据。取证（codex.exe **0.151.0-alpha.7.1** + 本机 `logs_2.sqlite`）：
  - 二进制里有 `remote compact task` / `remote compaction v2` 字面量，源文件
    `core/src/compact_remote{,_request,_v2,_v2_attempt,_v2_images}.rs`；
  - 同族的 remote control **有**门禁且留了日志：`remote control requires ChatGPT
    authentication; API key auth is not supported`（本机库里最后 5 条就是它）。
    **remote compaction 没有这道门禁** → 拿 API key 打官方 → 必然 401；
  - 那条会话日志里 `auth_mode=Some(ApiKey)` —— Codex 认定当前是 api-key 模式，正是我们写
    auth.json 的直接后果（那道 UI 门只认「非空 `OPENAI_API_KEY`」，见 `apply_auth_at`）；
  - **`RemoteCompactionV2` 就在那次会话生效的 55 个 features 里 —— 它默认是开的**，
    所以这条路径对**每台**接入过的机器都成立，只是要会话长到触发 auto-compact 才撞上。
  <br>🔴 **所以那句 401 有两条来源。** 别再从「用户报了 `Incorrect API key provided`」反推
  「一定漂移了」，也别反过来（这一轮两个方向都走错过一次）。**分辨判据：正常对话通不通** ——
  通就是平台功能，每次都 401 就是漂移。codex.rs 模块头矩阵已补这一行，
  `DriftState::FellBackToOfficial` 那句「**只有这一支**会出现」已改。
  <br>**关闭办法（三条实测，各有对照组）**：`~/.codex/config.toml` 的 `[features]` 下加
  `remote_compaction_v2 = false`。
  ① **键名被当前版本正式认识**：`exec --strict-config` + 该键 → 配置加载通过；换成胡编的名字
  → `unknown configuration field \`features.definitely_not_real_xyz\``（**对照组证明这道校验
  真的在跑**，不是恒绿的门）。② **关掉真的生效**：`RUST_LOG=info` 下生效 features 列表里
  `RemoteCompactionV2` **消失**，而 `CompactionImageBudget` 仍在 —— 是精确关掉那一个，
  不是整段丢失。③ **未知键默认静默忽略**（不加 `--strict-config` 时 exit 0）→ 日后 Codex
  改名/移除该 flag **不会**让用户的 Codex 起不来，但那行会**静默失效**、报错悄悄回来。
  ③ 是这个方案唯一的软肋，要盯就用 `--strict-config` 做 `#[ignore]` 真二进制探针
  （同 `catalog_is_accepted_by_the_real_codex_binary` 的模式）。
  <br>⚠️ **`[features]` 表可能已经存在**（本机就有 `js_repl = false`）—— 要在已有表里加行，
  另起一个同名表会让**整份 config 加载失败、Codex 直接起不来**。
  <br>🔴 **已改为接入时自动关掉它（2026-08-31，v0.1.46）—— 原先那句「刻意不替用户写这个键」
  已被推翻，别再引用**。实现是 `codex_catalog::disable_remote_compaction`，与模型目录同一次写盘。
  <br>推翻的理由是**代价对比**（用户当天第二次报同一句 401 之后定的）：
  不写 = 接入状态下每次自动压缩必然 401、报错文案用户看不懂、而且**我们能修他却只能手改**；
  写 = 用户若**绕过「还原」**手改 config 切回官方登录时这行会留着 → 远端压缩静默关着，
  而那可感知度低（降级到 Codex 自己的本地压缩兜底）且只在那一条路径上成立。
  <br>**三条边界，每条一测**：只在该键**不存在**时写；显式 `true` 一律不覆盖（那是用户的明确
  意图，同 #6087 那条教训）；`[features]` 已存在就加进**同一张表** —— 另起一个同名表会让整份
  config 加载失败、**Codex 直接起不来**。用户把 `features` 写成非表时不碰。
  <br>⚠️ **原先列的第三条理由「还原时要额外清 `[features]`」是错的，别再引用**：`restore` 从
  `.bak` 整份恢复 `config.toml`，我们加的键会自动消失（与 `model` 键同一个机制）。
  这条勘误正是推翻上面那个决策的依据之一。
  <br>**危害限于「一句看不懂的报错」**：外发的是占位符、不含任何真实凭据；Codex 侧有本地压缩兜底
  （`auto_compact_fallback_prompt` / `auto_compact_fallback_buffer_tokens` 都在二进制里）。
  ⚠️ **未验证**：失败后回落本地压缩的实际行为、关掉该 feature 后 auto-compact 是否完全正常。
  <br>**三条防线里只有第 1 条对这条路径有效**（占位符自解释）。防线 2（漂移检测）结构上测不到它
  （config 完好、auth.json 也是我们写的正确形态，**没有任何异常信号**，故刻意**不加**新的
  `DriftState` 分支）；防线 3（还原时解除）只在用户主动还原后才生效，而那时 Codex 也不再走我们。
  **用户来问我们、而不是去 platform.openai.com 查自己的 key，就是第 1 条防线在起作用**
  —— 那个 `SEE-SYNA` 前缀不是花招。
- **对外模型清单改并集 + 模型感知路由（2026-08-31，用户提的需求）**：实现在
  [`model_pool.rs`](src-tauri/src/model_pool.rs)（`#[path]` 挂 `proxy` 下 —— `proxy.rs`/
  `store.rs`/`model.rs`/`service.rs` 余量全是 0）。
  <br>🔴 **先纠正一处认知**：用户提的「故障转移走兜底默认模型」**早就实现了**
  （`resolve_model_detail` 六级：映射 → 三档 → 原生 → `default_model` → 列表首个 → 透传，
  `default_model` 在 KeyEditor 里有完整 UI）。真正取交集的只有**对外可选清单**
  （`discoverable_models`，5 个消费者：`/v1/models`、三端客户端配置、Codex 目录、
  应用内下拉、`model_choice::pick`）。
  <br>🔴 **两半必须同一次上线，单独任何一半都比改之前糟**：候选排序键原本是
  `(余额耗尽, priority)`，`requested_model` 只喂给模型锁、**不参与排序**。只把交集改并集的
  表现是「用户在菜单里选 `glm-4.6`（只有备用 Key B 有）→ 主 Key A 排第一 → A 上落
  `default_model` → **第一跳就被静默换掉，压根没等到故障转移**」，而并集里绝大多数模型
  都只有部分 Key 支持，这是**常态不是边缘**。反过来只改排序则永远无事可做（交集里每条 Key
  都认识每个名字）。
  <br>**旧口径的代价从来不是零**：交集为空时它回退主 Key 超集，`codex_catalog` 里那句
  「目录里可能有备用 Key 服务不了的条目、故障转移到那条时会 404」记的就是这条路。
  <br>🔴 **判据是三态不是两态，这是本轮最重要的一条**：`Confidence::{Native, Unknown, Fallback}`
  （变体顺序就是排序优先顺序）。第一版写成两态（把 `Passthrough` 并进「不支持」），被一条
  **既有**端到端用例当场抓住 —— 一条**压根没配模型信息**的 Key 会把名字**原样透传**给上游，
  上游很可能认识它，判成「不支持」等于对一个本来会成功的请求回 503。
  判据与 `balance_gate` 的「**查不到 ≠ 为零**」完全同源（那里也是三态）。
  <br>**报错判据刻意不按分类分支**（用户原本选的是那个），而是「**这个名字我们宣称过吗**」：
  在并集清单里 → 用户从我们给的清单里选的 → 全池服务不了就是我们撒谎 → **503 + Retry-After
  + 可折叠 warning**；不在 → 客户端自己编的（Claude Code 的 `claude-haiku-4-5-20241022`
  带日期后缀、Codex 未重启时仍发内置 `gpt-5.6-*`）→ 照旧降级。
  <br>为什么更准：**Claude 桌面端是混合的** —— 既有模型选择器（用户选）又会自动发家族名
  干杂活（`tier_rewrite` 为 `true`）。按分类判会让它的杂活调度在「没配三档」时直接失败；
  按「宣称过吗」判，同一条规则自动分清了这个混合体的两半，且**零 `CategoryMeta` 改动**。
  <br>**503 不用 404**：模型并非不存在，是它的服务者**暂时**不可用；404 会让客户端认定
  永久不存在、可能把它从自己清单里划掉。Retry-After 取「支持它的那些 Key 中最早解除的时刻」
  （单条取熔断与模型锁里更晚的那个，跨 Key 取 min），不给凭空常数。
  <br>**主 Key 徽标 / 托盘 / 状态条不受影响**：那些读 `enabled_keys_sorted`（配置态事实来源），
  与 `balance_gate` 完全同一判据 —— 有**反向**判据钉着「那个函数里不许出现 `may_serve`」。
  <br>**Codex 目录的档位与窗口两维也改成按模型算**（`owners_of`，口径取 `may_serve`）：
  不改的两个失效都是静默的 —— 一条 Chat 协议的备用 Key 抹掉**全部**模型的档位声明
  （含 Anthropic Key 独有的）；全池取窗口最小值让独有模型被别人的低值压小 → Codex 提前压缩。
  <br>**新增跨语言判据** [tests/discoverableModelsParity.test.ts](tests/discoverableModelsParity.test.ts)：
  `modelSets.ts` 自己的注释一直写着「两份实现必然漂移」，而这条缝**至今没有机械判据**
  （既有 5 条 parity 测试都不管它）。分叉的表现是静默的：界面列一个后端没宣称过的名字 →
  转发时被当成「客户端自己编的」放过 → 静默降级。
  <br>**13 条注入全部有结论**（11 变红、1 按预期仍绿、1 是锚点自检）。其中一条注入
  「`Confidence` 的 Native 与 Unknown 互换」第一次**仍绿 = 真盲区**：所有排序用例都是
  Native vs Fallback，**没有一条压 Native vs Unknown**，于是一条空配置 Key 抢在真正认识
  该模型的 Key 前面不会被发现。已补 `a_key_that_knows_the_model_outranks_one_that_merely_might`。
  <br>⚠️ **注入脚本自己被行尾骗了一次**：`modelSets.ts` 是 **CRLF**（Rust 那些是 LF），
  LF 搜索串静默没匹配 → 报「注入后仍绿」。同 CLAUDE.md 里 `Cargo.lock` 那条。
  已改为按目标文件归一行尾。另一次是 vitest 的输出带 ANSI 颜色码，
  `/Tests\s+(\d+) failed/` 匹配不上 → 一条真变红的注入被报成仍绿；改用**退出码**判红，
  并额外要求输出里出现测试文件名（防「路径打错、压根没跑」被当成变红）。
  <br>**「多 Key 取交集」这句话散在 9 处**，全部改过（`service.rs` / `tools.rs` / `lib.rs` /
  `model_choice.rs` / `codex_catalog.rs`×4 / `modelSets.ts`×2）；`editor.defaultModelHint`
  这条用户可见文案补上了「清单里的名字全池都服务不了会直接报错，不会悄悄换」。
  <br>**零棘轮抬高，两项下调**：`proxy.rs` 3103→**3084**（`discoverable_models` 搬走）、
  `store.rs` 2938→**2903**（`candidates_for` 收成一行委托）。
  当前基线 `cargo test --lib` = **986 passed / 0 failed / 6 ignored**，
  `npm test` **150 passed / 21 文件**，clippy 干净，`tsc --noEmit` 干净，`npm run gates` 全绿。
  <br>📌 **仍未验证（真机才能闭环）**：① Claude Code `/model` 列表是否变长且选中后真的
  路由到那条 Key；② Codex 重开后菜单条目数与各模型的档位选择器；③ 桌面端选择器不为空
  （并集之后 `strict_model_id` 会滤掉更多名字，`warn_desktop_unacceptable_models`
  照常提示但会变密）；④ 故意熔断独有模型的支持者，确认拿到 503 而不是别的模型的回答。
  <br>⚠️ **一条已知代价，需要实测再决定**：Codex 目录是 full replacement 且**每条**内嵌
  一份 20903 字节的官方 `prompt.md` 副本 —— 今天 9 条 ≈ 190 KB，6 条 Key × 30 个模型的
  并集会到 **~3.6 MB**。影响限于 Codex 启动时多解析一次（`model_catalog_json` 官方注明
  "applied on startup only"）。要加条数上限的话必须**落警告事件**，不静默截断。
  <br>**收尾追问「三档只对 Claude 生效吗 / 三档没配会不会报错」，查出一个覆盖缺口（2026-08-31）**：
  三档的门在 `match_tier` 开头（`CategoryMeta::tier_rewrite`）—— CLI 与桌面端 `true`、
  Codex `false`，故 Codex 分类的解析顺序天然就是「映射 → 同名 → 默认 → 首个 → 透传」。
  Codex 与 CLI 两侧都有测试（`codex_category_never_matches_tier` +
  `non_codex_category_still_matches_tier`），而**桌面端那一位零覆盖**：把它改成 `false`
  全套 990 条一条都不红（注入实测）。失效形态是静默的 —— 桌面端按任务自动发的家族名不再被
  改写、落兜底链换成别的模型。已补 `claude_desktop_also_rewrites_through_the_tier_table`，
  注入即红且**只红它**。
  <br>另补一条回归钉住「三档一个都没配时 CC 的家族名不会被本轮的 503 闸门拦下」
  （`claude_code_family_names_are_never_blocked_when_no_tier_is_configured`）——
  那是本轮最坏的可能回归：CC 每次会话都发 `claude-*-4-5-<日期>`，一旦变 503 就是**全废**
  而不是「某个模型不能用」。不会发生的原因在判据 ②：`serviceable_models` 只在配了三档时
  才追加**不带日期后缀**的家族代表名，CC 实发的带后缀名字压根不在清单里。
  <br>⚠️ **我为此写错过一句话，教训值得记**：新加测试的文档里我声称「Codex 不走三档这条判据
  此前零覆盖」，依据是 `grep tier_rewrite` 只命中一个使用点、没有测试。**注入时被打脸** ——
  既有那两条测试是通过「构造 Codex 分类的 Key 调 `resolve_model_detail`」覆盖的，
  压根不含 `tier_rewrite` 这个字面量。已删掉那条重复测试、只留真正缺的桌面端那一维。
  **按字面量搜不等于按行为搜**；断言「此前没有覆盖」之前，先把要注入的那处改坏跑一遍。
  <br>🔴 **代码审查又从本轮自己身上查出一条高危缺陷（2026-08-31，v0.1.44 前）**：
  `reject_if_unserviceable` 的判据②用**裸字符串**比较 `requested` 与并集清单，**没有先剥
  `claude-synaroute-` 网关别名前缀**。而 `/v1/models` 对非 claude/anthropic 前缀的名字一律
  包这个前缀（CLI 只展示这类 id），`resolve_model_detail` 的注释原文就写着「选中后客户端
  发回别名」。于是第三方中转的模型名（glm / deepseek / kimi / gpt / grok… 几乎全是非 claude
  前缀）在这里**永远认不出** → **整条 503 闸门在 Claude CLI 分类上整体失效**，静默降级照旧
  发生，而那正是本轮要消除的东西。
  <br>**判据①不受影响**（`confidence` → `resolve_model_detail` 内部已经剥过），所以失效是
  静默的；而既有 12 条 reject 用例的模型名**恰好都不带前缀**，全绿。这是本仓「判据存在 ≠
  判对了维度」的又一例，只是这次错的维度是**名字形态**。已加
  `the_gateway_alias_prefix_must_be_stripped_before_the_advertised_check`（注入即红），
  文案与事件折叠键也一并改用剥后的真实名（带前缀那个串用户从没见过）。
  <br>同轮另修三条：**错误文案里的可用模型清单无上限**（并集下可达上百条 ≈ 4 KB，而同一份
  文本要进 HTTP 响应体 + 事件环 + `logs/*.jsonl` + 诊断报告最近 200 条 —— 本仓对上游与日志
  体积一贯设上限，这里是唯一一处会随用户配置线性膨胀的用户可见文本；已收成
  `MAX_LISTED_MODELS = 8` 并如实报总数）；`discoverable_models` 的去重从 `Vec::any` 的
  O(m²) 改成 HashSet；`CategoryPage.tsx` 那句 import 注释还是交集时代的说法，与
  `modelSets.ts` 里已改的同一句话分叉。
  <br>⚠️ **`sort_by_key` → `sort_by_cached_key`**：排序键第一位现在是 `confidence`，里面有
  一次 `resolve_model_detail`（带 `to_ascii_lowercase` 分配）。`sort_by_key` 在比较过程中
  **反复**调用 key 函数（O(n log n) 量级），而这是转发热路径上每请求一次的地方。

- 🔴 **漂移检测在最危险的那个组合下沉默（2026-08-31 用户实报，已修）**：用户另一台机器
  **每次对话都 401**（`api.openai.com` + 我们的占位符），而 SynaRoute **一个告警都没弹**。
  <br>成因链：`drift_state` 在 `is_intact` 之后第二道就是 `if !applied { return NotApplied }`，
  而 `NotApplied` 在 `drift_warning` 里 `return None`。于是「**副文件不在 + auth.json 里占位符
  还武装着**」这个组合完全沉默 —— 而它恰恰最坏：config 不指向我们、假 key 却还在，
  Codex 每次请求都把它发给官方，用户看到 401 却在应用里找不到任何线索。
  <br>已改为 `if !applied && !auth_carries_our_placeholder(auth_path)`：占位符武装着就继续走形态
  判定（落 `FellBackToOfficial { placeholder_armed: true }`，那支文案本来就最全）。
  **对照仍在**：占位符不在时 `!applied` 照旧安静，否则每个没接入 Codex 的用户都被打扰。
  <br>**`believed_applied` 为什么会判否**（两条，都不是「用户没接入过」）：
  ① 还原/停止中途失败 —— config.toml 交还成功、`.bak` 已删，而 auth.json 的解除失败；
  ② 🔴 **接入被幂等短路、`.bak` 从未创建** —— `backup_and_write_bytes` 在「序列化结果与磁盘
  一致」时不备份不写，`apply_auth_at` 同样在占位符已在时早退。**把配置从另一台机器拷过去再点
  接入**就会走进这一支：两个副文件一个都不生成，此后 config 一被改掉就永久沉默。
  <br>本轮修法对两条成因都有效（它不再依赖 `applied`）。**刻意没改 `believed_applied` 本身** ——
  那要引入一份独立的「已接入」状态记录，而「占位符武装」这个信号已经够了。
  <br>**顺带修掉一处过时的用户可见文案**：那支告警写着「报『Incorrect API key provided:
  `synarout***roxy`』」，而占位符 08-26 就换成了 `SEE-SYNAROUTE-…`（掩码 `SEE-SYNA***OUTE`）。
  用户眼前的报错与告警说的是两个串 → 他会判定「这告警说的不是我遇到的事」，
  而那段文案唯一的作用就是把他从「去 platform.openai.com 查自己的密钥」拉回来。
  判据 `the_drift_warning_quotes_the_placeholder_that_is_actually_written` **从常量派生**
  （前 8 位 + 后 4 位 + 历史值不许再现），换占位符时自动变红 —— 靠人记得改文案已经失败过一次。
  <br>两条注入均验证变红：条件退回 `if !applied` → `left: NotApplied`；文案换回旧串 →
  「前 8 位对不上」。

- **模型映射对齐 cc-switch：菜单显示真实模型名 + 对外名自动生成（2026-09-02，用户报的痛点）**。
  完整取证与复现命令在 [docs/14 第二十二节](docs/14-交接与待办清单.md)。三句最要紧的：
  <br>🔴 **两端都有官方的「显示名」通道，且都是 display-only、不过合规判据**：桌面端
  `inferenceModels[].labelOverride`（官方文档原文点名用途包含 "gateway routing aliases"，
  消费点 `r.labelOverride ?? i?.name ?? r.name` 优先级最高）、CLI `/v1/models` 的
  `display_name`（`claude.exe` 的 `TSv()`：`label: o.display_name ?? o.id`）。
  也就是说 `glm-5.3` 完全可以显示在菜单上 —— 只要写进 `name`/`id` 的是合规别名。
  **docs/14 第九节那张「桌面端 ✗」的表只管 id，不管显示名**，已在那里补了说明。
  <br>🔴 **恒等映射与直连必须给 `label = None`，不能给「与对外名相同的字符串」**：
  桌面端没有 `labelOverride` 时走 `Vwt(name)` 把 `claude-opus-5` 派生成友好的
  「Claude Opus 5」，写一个等于 outward 的 label 反而把它降级成裸 slug ——
  「加了功能、界面变丑」。而用户的真实配置里就有 `claude-opus-5 → claude-opus-5` 这种恒等行。
  收在 `advertise::menu_label` 一处，四个来源共用。
  <br>🔴 **`claude-fable-5` 必须显式列出才可用**（这是补 Fable 档的真正理由，不是凑数）：
  CLI 的第二道 filter `pY(o.id)` 会把「恰好等于官方模型 ID」的条目丢掉以免与内置列表重复，
  而 fable5 那组是**特例放行**。**刻意不加 mythos** —— Project Glasswing 限定，
  普通用户拿不到，做出来是一个永远选不到的死配置。
  <br>实现在 [`model/advertise.rs`](src-tauri/src/model/advertise.rs)（对外清单的**唯一**产出点，
  `serviceable_models()` 退化成它的投影）+ `model_pool::advertised_pool`（`discoverable_models`
  是它的投影，故 10+ 个只关心名字的调用点一行没动）+ `proxy/models_endpoint.rs` +
  `tools/desktop_profile.rs` + `ModelMappingSection.tsx` + `i18n.mapping.ts`。
  <br>**对外名自动生成零新增 IPC**：复用 `checkDesktopModelNames`，前端构造一份把
  `expectedName` 置成 `realName` 的探测副本，拿回 `issues[].suggestion`。
  CLI/Codex 分类不需要建议（无合规约束 + `to_gateway_model_id` 自动包前缀），直接用真实名。
  <br>⚠️ **副作用要如实告知，别隐瞒你知道会发生的事**：设了 `labelOverride` 后桌面端会在
  系统提示词里追加「本部署把该模型标注为 X」。方向上是好事（模型不再误以为自己是 Claude），
  但它改变模型可见上下文 —— 文案 `editor.mappingDisplayNote` 只在用户真填了显示名时才出现。
  <br>⚠️ **顺带修掉一句只覆盖一半的注释**：`proxy.rs` 原写「display_name 用真实名」，
  而那**只在无映射时为真**（那时对外名恰好 == 真实名）。同类还有 `model.rs` 那句
  「CLI 丢弃 id 不以 claude/anthropic **开头**的条目」—— 实测是**子串**匹配
  （我们 `starts_with` 是更严的一侧，方向安全，故不放宽，只改措辞）。
  <br>**16 条注入全部有结论**（后端 9：8 变红 + 1 条**编译器**护栏 —— `TIER_FAMILY` 数组长度
  标注为 4，少一条编译不过，这一点写进了那个常量的文档，否则下一个人会以为那里有测试在守；
  前端 7 条全变红，含「新 i18n 分片是否真进了对称性保护范围」那一条）。
  新增两条跨语言判据：`modelMappingFieldParity`（`providerKeyDraftParity` 只管 `ProviderKey`
  **顶层**字段，管不到 `mappings[]` 里面 —— 那条缝里的失效形态与 `allowInAggregate` 那次
  一模一样）、`modelMappingRows`（本仓无 jsdom，故把两条用户可感知的规则抽成纯函数再测 +
  一条接线判据）。
  <br>⚠️ **判据自己被模板串骗过一次**：解析 ``id: `m_${Date.now()}` `` 时「找配对右括号」
  在 `${…}` 的 `}` 处停下，只抽到 `id` 一个键、把另外三个报成缺失。
  **解析 JS 对象字面量前先把 `${…}` 挖掉。**
  <br>**零棘轮抬高，五项基线下调**：`model.rs` 2067→2064、`proxy.rs` 3036→**2936**、
  `tools.rs` 1909→**1797**、`KeyEditor.tsx` 1624→**1452**、`i18n.ts` 1469→**1434**。
  <br>📌 **仍未真机验证**（浏览器预览已过：四档渲染 / 三格表头 / 选模型自动填对外名 /
  显示名 placeholder 跟随 / 改过的对外名不被覆盖）：桌面端重启后菜单是否真显示 `glm-5.3`、
  选中后能否正常对话、系统提示词那句是否出现、CLI `/model` 的 label 与 description、
  以及 fable 档在两端的表现。
  <br>🔴 **「还有什么没做」这一问又查出补 Fable 时漏掉的三处（2026-09-02 同日，已修）** ——
  全部是「加了第四档，但别处还在枚举三档」，且三处的失效方向都静默：
  <br>① `fallback_model_for_empty_request` 与 ② `probe_model` 各写了一份硬编码
  `[&self.tier_opus, &self.tier_sonnet, &self.tier_haiku]`。于是**只配了 fable 档**的 Key：
  下游没给模型名时我们对一条明明有模型信息的 Key 说「它没有任何模型信息」；
  健康探测选不出模型 → 退回轻量 `/models` 探测 → 按那个函数自己的注释
  「被上游 401/403 误判失败而反复熔断，即便真实业务完全正常」。
  已收成 `advertise::configured_tier_models`（唯一枚举点，顺序与对外清单一致），
  并加源码级判据钉住「生产段里不许再出现那种硬编码档位数组」。
  **加第五档时只需改 `TIER_FAMILY`** —— 只有那张表有编译器护栏（数组长度标注）。
  <br>③ `tools.rs` 清 `ANTHROPIC_DEFAULT_*_MODEL` 残留的清单只有三个键。
  取证：`claude.exe` 里 `ANTHROPIC_DEFAULT_FABLE_MODEL` 出现 **14 次**
  （`..._MYTHOS_MODEL` 是 **0 次**，故刻意不列它）。而 cc-switch 的档位表里就有 Fable ——
  用户从那边切过来时残留的这个键不清，`/model` 里会多出一个指向**旧值**的 fable 项，
  且它绕过我们的档位映射。3 条注入全部变红。
  <br>**教训**：加一个字段，要搜的不是「这个字段名」（它还不存在），
  而是**「与它同族的那些字段名」**（`grep tier_opus` 一下就看到两处硬编码三元组）。
  顺带把用户可见的日志文案「三档命中」改成「档位命中」—— 用户配了 fable，
  日志说「三档」会让他以为走的是另一条路。

- **Key 卡片加「复制配置」（2026-09-02，用户报的痛点）**：「同一供应商有不同 key，新建太麻烦了」
  —— 而 baseUrl / 协议 / 模型列表 / 映射 / 档位 / 余额查询 / 计费倍率 全都一样，真正要换的只有密钥。
  规则收在 [`src/lib/keyCopy.ts`](src/lib/keyCopy.ts)，入口是卡片上的第三个图标按钮。
  <br>**打开预填好的编辑器，而不是「点一下就落盘一条副本」**：后者会立刻多出一条
  `hasSecret: false` 的**启用** Key，它进候选池后每次请求都取不到密钥。而用户点复制的下一步
  本来就是填密钥。
  <br>🔴 **必须用展开式 `{...k}`，不许改成逐字段列举**：白名单式的失效方向是静默的
  （`ProviderKey` 日后加字段 → 复制时漏掉 → 用户以为设置跟过来了）。有一条**逐字段对账**的
  测试钉住它（不是源码级 grep —— 那种判据太容易被写法绕过）。四项覆盖各对应一个具体后果：
  `id: ""`（否则 `upsert_key` 按 id 认领 → **直接覆盖掉原 Key**）、`hasSecret: false`
  （否则编辑器显示「已配置，留空则不修改」，用户不填就保存 → config 说有密钥、库里没有）、
  `health` 归零（否则副本带着**另一条 Key** 的熔断计数）、`name` 加「（副本）」后缀。
  <br>**`priority` 刻意不动**：副本必然与原 Key 撞同一个值，而 `upsert_key` 的新插入分支
  正是为此建的（撞了就顶到队尾 `max+1`，其注释原文「判据放在**碰撞**而不是无条件重编号上」）。
  前端再猜一个数字只会两处打架。
  <br>🔴 **`KeyEditor` 的 `isNew` 判据从 `!initial` 改成 `!initial?.id`**：复制传进来的是
  `id: ""` 的草稿，它确实是新建的一条。按 `!initial` 判会让标题写「编辑 Key」、
  并放过「拉模型前先填密钥」那道校验（那时点拉取会拿空 id 去密钥库取，报的是底层错误、
  不是就地可行动的提示）。对原有两条路径行为完全不变。
  <br>🔴 **抽屉的 `key` prop 必须带打开序号**（`editorSeq`）：复制路径下 id 恒为空串，
  于是「连续复制两条不同的 Key」两次的 key 完全相同 → React 不重新挂载 → 抽屉标题换了、
  表单里还是上一条的内容。那正是 App.tsx 里早就记过的事故形态，只是这次触发者从
  「切换编辑对象」变成了「复制」。7 条注入全部变红，含 4 条**接线**判据
  （按钮 → 分类页透传 → App 调 `makeKeyCopy` → 编辑器按新建对待）。
  <br>**零棘轮抬高**：`KeyEditor.tsx` 顶在 1452，靠删掉一段与 `bridge.ts` 重复的注释
  （「判据不在前端复刻」那三行两边都写了）+ 把 `isNew` 的长解释搬进 `keyCopy.ts` 腾出来。
  ⚠️ 中途踩了 CLAUDE.md 记过的「腾空间是删、不是重排」—— 第一次改注释只是把 4 行断成 3 行，
  减了 1 行，白跑一次门。
  <br>📌 浏览器预览已验证：按钮出现在 6 张卡片上、复制后标题为「新增」、密钥框空且要求填、
  映射/档位/模型列表全部沿用、**连续复制两条不同 Key 显示的是各自的内容**。

- **对标五家网关后借鉴的第一批（2026-09-02）**：读了 ccLoad / CLIProxyAPI / EasyCLIProxyAPI /
  cc-switch / OmniRoute 的源码（走 GitHub contents API —— clone 与 raw 在本机被封）。
  可借鉴机制的**文件级索引**在会话记忆 `gateway-competitor-source-map`，别再重新摸一遍。
  本批做了三条「修缺陷而非加功能」的，都零 UI：
  - 🔴 **非流式「200 但正文是错误」此前被记成成功**
    （[`proxy/soft_error.rs`](src-tauri/src/proxy/soft_error.rs)）。流式那半早修过
    （`sse_error.rs` + `saw_upstream_error` + `record_stream_end`），**非流式一直开着**：
    `record_live_success` 坐实成功、`fail_count` 减半、短路窗口解除、日志页一条绿色「路由」，
    而客户端拿到的是错误。命中即降级成 **502** 走完既有失败链路（转移/记账/last_err 全复用）。
    <br>降 502 而不是留 200：留着 200 会让 `status_counts_against_breaker` /
    `all_failed_is_hard_error` 拿一个**落在定义域之外**的码去判，行为是碰巧的。
    502 精确落进「5xx：临时、**不罚 Key**、可重试」那一支，而语义本身也准确。
    <br>**刻意不计熔断**：判据读的是上游自由文本，误判必然有；不罚的代价是「白耗一次往返」
    （故障转移已让用户拿到正确回答），罚错的代价是屏蔽一条好 Key 60s。
    <br>**必须落一条 error 级事件**：日志页会显示 502 而上游明明回的 200 —— 不落就是假现场。
    同 `record_stream_end` 的处置（不改已写出的那行，**追加**一条）。
    <br>🔴 **同一个洞的另一半：大脑聚合走 `ToolSession`，完全不经过 `proxy.rs`。**
    修之前它不会静默成功，但会报成「响应无法解析」—— 把人指向我们的解析器。
    判据抽成 `upstream::body_is_upstream_error`，**两条链路共用**。
    两道收窄门（顶层必须是对象 / `error: ""` 空串占位不算错误）也在里面 ——
    后者是 `upstream_error_message` 的 `null` 防线挡不住的（`is_string()` 对空串为真）。
    <br>⚠️ 「顶层必须是对象」那道门与 `upstream_error_message` **行为重叠**（注入实测仍绿），
    门保留：它表达语义边界，不该依赖另一个函数的实现细节。同 `codex_catalog` 那条。
  - 🔴 **Anthropic thinking 补上 adaptive 形态**
    （[`upstream/thinking_effort.rs`](src-tauri/src/upstream/thinking_effort.rs)）。
    `anthropic_to_openai` 原先**只读 `thinking.budget_tokens`**，下游发
    `thinking.type="adaptive"` + `output_config.effort` 时档位**整个丢掉**（请求正常返回、
    只是不思考了）。取证：CLIProxyAPI `internal/thinking/apply.go:640` 明确处理它，
    ccLoad 把 `enabled` 直接称作 **legacy** 并主动归一化。
    <br>讽刺的是同一个 `output_config` 信封我们**已经在用**（`structured_output.rs` 的
    `format`，那里还钉过「不是 `output_format`」）—— 一个字段跟上了、另一个没有。
    <br>🔴 **`max` 必须翻成 `xhigh`**：中枢档位表没有 `max`，原样传过去走
    `_ => return None`，也就是**用户选了最高档反而完全不思考**。同
    `codex_catalog` 刻意不声明 `max` 档的那个坑。测试用 `apply_pending_thinking` 反证过。
    <br>**出方向刻意仍发 legacy**：`enabled`+`budget_tokens` 已在所有用户的中转站上跑通过，
    换 adaptive 是拿已验证的兼容面赌未验证的，而那条路上没有回退。要改先拿到中转站的实际响应。
  - 🔴 **上游 `Retry-After` 形成配额窗口**（[`quota_window.rs`](src-tauri/src/quota_window.rs)，
    `#[path]` 挂 `health` 下，弹性**第四层**）。**这条替换了原计划的「手填 RPM 限额」**
    （ccLoad 的 `channel_rpm_limiter.go`）：同一个目标 —— 让「429 刻意不计熔断」这条正确规则
    不再有代价 —— 但数据来源是**上游自己送上来的**而不是用户手填，零新增字段、零 UI、
    收益不依赖用户配置。正是 ccLoad README 那句 "explicit upstream reset deadlines take priority"。
    <br>**刻意不是熔断，三处语义都不同**：`record_live_success` 不清它（另一个模型成功不代表
    配额恢复）、不进 `HealthState` 不落盘（Retry-After 是秒级量，持久化只会让重启后被陈旧窗口
    挡住）、不参与「主 Key 是哪条」（那是配置态，同 `balance_gate`）。
    <br>**时长夹 300s 上限**：上游填 86400 时把 Key 挡一天不可接受（用户可能刚充钱），
    过期后最坏白撞一次 429。全池都在窗口内时由 `rank_candidates` 的兜底分支接管（各撞一次）。
    <br>⚠️ **进程级表 + 共用短测试 id = 跨模块串台，真踩过**：功能一上线全量测试红 **8 条**
    （单独跑本模块永远绿）。`proxy.rs` 测试里 **37 处**用 `key("k1"/"k2", …)`，其中三条会让
    上游返回 Retry-After → 它们武装的窗口挡掉了**别的用例**的候选。本模块的串行锁只保护自己。
    修的是**夹具**（那三条改用 `ra*`/`mp*`/`mf*`，本模块一律 `qw_*`），生产 id 是 UUID 不会撞。
    **加新的「上游返回 Retry-After」用例时必须给它独有的 key id。**
  <br>⚠️ **注入⑤第一次仍绿**：判据写成「事件条数不变」，而那条事件**可折叠** ——
  同 collapse key 再 append 会折进原来那条，`len()` 恒为 1。已改为断言 `repeat`。
  这是本仓**第二次**栽在这里（B4 注入⑧同一个坑）。
  <br>📌 **仍然刻意未做**（别当遗漏）：**并发限流**要让槽位活到响应体 drop，
  而唯一合适的挂点 `guard_stream_idle(resp.bytes_stream())` 有源码级判据钉着「恰好 2 次」，
  改签名会让那条判据失效 —— 属独立改动。`quota_window` 在**聚合路径**的接线也没做
  （聚合按 `keyId::model` 精确调用、不走故障转移，窗口对它自己无用，但同一条 Key 的配额是
  共享的，故有中等价值）。**健康探测那条刻意不接**：探测的 429 可能只是探测端点在限流，
  武装窗口会误伤一条业务完全正常的 Key（同 `probe_model` 注释里那个「被 401/403 误判」的同族）。
  <br>**零棘轮抬高**，`convert.rs` 基线反而 1684 → **1668**。

- **Key 删了金额还在（2026-09-02，用户报的问题）**：「key 删除了用量要可看，价格应该是算好的」。
  实现在 [`usage_keys.rs`](src-tauri/src/usage_keys.rs)（`#[path]` 挂 `usage_cost` 下）。
  <br>🔴 **勘误（2026-10-12，用户改了策略）**：「key 删除的时候 对应的记录也可以删除了」——
  **用删除按钮删 Key 现在会一并删掉它的用量与墓碑**（确认框写明、不可恢复）。墓碑只剩一个用途：
  不经删除按钮离开配置的 Key（Replace 导入、手改 config），它们的行带「（已删除）」并可在用量页
  「清理」。下面这段描述的是旧策略，别照它把删除改回「保留用量」。
  <br>根因：算金额要的两样东西（代表模型、计费倍率）**只存在于 `ProviderKey` 里**，
  而用量是纯累加值、删 Key 之后仍保留 → 那些行的金额永远是「—」，成因 `KeyDeleted`
  的可行动项写着「无」。
  <br>🔴 **存「事实」而不是存「金额」**：单价表会被修正（本仓的表曾整体偏 3 倍、opus 用退役价），
  存死金额那批历史就永远错着；存模型名+倍率会随表的修正一起变准，且与「Key 还在」走同一套
  `estimate_cost`，不会出现「删之前和删之后金额不一样」。
  <br>🔴 **挂在读路径而不是 `delete_key`**：直觉挂点是删除那一刻，但 `store.rs` 余量为 0，
  而这件事不需要那个位置 —— 只要 Key 活着时记下来，删除后自然就是墓碑。
  故挂在 `usage_cost::rows()`（用量页每次刷新都走它）。**零 frozen 文件改动。**
  <br>🔴 **`seen_day_ms` 按 UTC 日取整**：第一版用精确时刻，于是每次读都让该字段变一点、
  `merged == before` 永不成立、用量页轮询一次写一次盘（被自己写的
  `repeated_reads_do_not_rewrite_the_tombstone_file` 当场抓住）。取整到天后同一天内读多少次
  都不写，而活着的 Key 每天仍刷新一次 —— 后者是淘汰策略的前提（活着的必须永远比墓碑新）。
  <br>🔴 **新增 `key_deleted` 这一位**：`keyName` 现在对已删 Key 也有值（从墓碑还原），
  界面光看名字**分辨不出 Key 还在不在**，用户会以为它还能用。加墓碑之前不需要这一位
  （那时名字是空的、表格显示 uuid，异常一眼可见）。**这是本改动自己带出来的问题。**
  <br>📌 **本功能上线前就已删除的 Key 救不回来**（用户那 3 行）：模型名与倍率在删除那一刻
  就不在任何地方了。**不编造一个模型名去凑金额** —— 那会给用户一个看起来精确、实际凭空捏造
  的数字，比「—」糟得多。token 数仍计入总量，文案已改成如实说明「上线前就删掉了（不可恢复）」
  + 「之后删除的 Key 不会再有这个问题」。
  <br>**边界（都核过、都一致，别当遗漏）**：金额只有一条计算路径（`get_usage_with_cost` →
  `rows()`；`get_daily_usage` 只返回 token 桶、不含金额）；墓碑**不随配置导出走** ——
  `ExportPayload` 只有 `keys/brain/vendors/settings`，`usage.json` 本来也不走，
  用量是本机统计数据，跟着机器不跟着配置。
  <br>`usage-keys.json` 已加进 `audit:release` 的运行数据名单（含用户给厂商起的名字）。
  <br>📌 本批四个模块共 **27 条故障注入全部有结论**（26 变红 + 1 条按预期仍绿）。
  **仍未真机验证**：三条弹性改动都只有单测 + 注入，而 `quota_window` 会改变候选选择、
  是用户可感知的行为。发版前应走一遍：故意让上游回 429 + Retry-After，确认那条 Key
  在窗口内被跳过、事件流里有说明、且窗口到期后自动回来。

- **Codex 旧会话仍打官方（2026-09-03，用户报的 401）**：从官方登录切到 SynaRoute 后
  **每次对话都 401，而只有新建对话正常**。这是占位符外发的**第三条路径**，此前完全没记录 ——
  `config.toml` 完好、`drift_state` 判 `Intact`、一个字都不报。实现在
  [`codex_sessions.rs`](src-tauri/src/tools/codex_sessions.rs)（`#[path]` 挂 `tools/codex.rs` 下，
  理由同 `codex_catalog`：那个文件生产段 899/900、余量 0）。
  <br>**成因**：每条 thread **自带一个 provider 身份**，写在 rollout 首行的
  `session_meta.payload.model_provider`；app-server 的 `thread/resume` **用它覆盖 config 的根
  `model_provider`**。官方登录期建的对话记着 `openai`（内置、永远存在 → 不报
  `Model provider not found` 而是**静默**打 `api.openai.com`）→ 拿 auth.json 的占位符 → 401。
  <br>**四组实测**（隔离 `CODEX_HOME` + 两个本地探针分别扮演 config 的与会话里记的）：
  ① `codex exec resume` → 打 **config 的**（CLI 那条路不受影响）；② app-server 传
  `modelProvider:"stale"` → stale；③ app-server **不传** → **仍是 stale**（自己从 rollout 读的）；
  ④ 把 rollout 首行改成 current、不传 → **current** ✅ 改文件即修复。第 ③ 行是这个模块存在的
  理由：**不需要客户端传参**，所以我们改 config 再正确也管不到旧会话。
  权威协议定义可自己导：`codex.exe app-server generate-json-schema --out <dir>`
  （`Thread` 与 `ThreadResumeResponse` 的 `modelProvider` 都是 **required**）。
  <br>🔴 **别把第三方工具的说法当成这条的解释**：`Dailin521/codex-provider-sync` 与
  CodexPlusPlus 改的就是这两处，但两个 README 都只说「切 provider 后旧会话**从列表里消失**
  （可见性）」—— **打错上游这个后果它们没写**，而那才是 401 的来源。改的地方对、描述不全。
  故本模块的判据按**路由正确性**设计，不按可见性。
  <br>🔴 **rollout 是权威，sqlite 只影响列表侧**：恢复会话时 Codex 只
  `SELECT rollout_path FROM threads WHERE id = ?`（二进制里那条 SQL），provider 是从文件读的
  —— 第 ③ 组实测的夹具**根本没有 sqlite 记录**也照样生效。故 sqlite 那半是 best-effort
  （Codex 在跑时 WAL 常锁着），**核心修复不依赖它可写**。看到 sqlite 跳过就以为整个功能没生效
  是误读，代码注释里写明了。`sqlite/*.db`（新布局）与 `state_5.sqlite`（legacy）**两个都要写** ——
  只写后者在已迁移的机器上**静默无效**。
  <br>🔴 **只判/只改首行，依据是 Codex 自己写的 `"ordinal":0`**（本机 4 个 rollout 逐个核过，
  含一个 fork 出来的子会话）。CodexPlusPlus 遍历全文找 session_meta，那要把几十 MB 整个读进
  内存；而万一 Codex 日后挪走它，我们的表现是**首行认不出 → 跳过并计数**，不是静默改错行。
  写入走「新首行 + `io::copy` 剩余 → rename」，内存 O(1)、任何中途失败都不留半个文件
  （几百 MB 的会话做整份备份不现实，**清单 + 原子替换**合起来比备份强）。
  临时文件必须与目标**同目录** —— `%TEMP%` 跨卷会让 `fs::rename` 失败，而原子性全靠它。
  <br>🔴 **清单「首记即锁」，与 `.bak` 同一条纪律**：每个路径的原值只在第一次见到时记录。
  反过来做是**数据丢失级**链路 —— 第二次接入时文件已经是 target → 没有新条目 → 清单被覆盖成空
  → 还原时一个都改不回来，用户的旧对话永久指向一个已经停掉的代理端口。
  还原时**清单缺失就什么都不改**（不能退化成「全部改成当前 provider」——会把我们从没动过的
  cc-switch/手配会话一起改掉）。清单落 `%APPDATA%\SynaRoute\codex-session-providers.json`，
  受 `SYNAROUTE_DATA_DIR` 隔离。
  <br>**同步范围是所有 provider ≠ target 的会话，不只 `openai` 的**：用户那些自定义 provider
  在我们接入后未必还在 config 里，那种形态 Codex **启动即硬报错**、一个请求都不发。
  改了有清单可回滚，不改则没有退路。
  <br>🔴 **用户可见文案只说「已把 N 个旧对话指向 SynaRoute」，绝不说「已恢复可用」**：
  跨账号恢复时 Responses 的 reasoning 带 `encrypted_content`、由原账号加密，可能解不开
  （与 `THINKING_SIGNATURE_INVALID` 同族）。那是我们手里的信息支撑不了的承诺。
  <br>**同步挂在 `with_rollback` 之外**：它失败时接入本身是成功的（config 与目录都写对了、
  新建对话可用），放进去会把一次成功的接入整个回滚，用户从「旧对话不能用」变成「全都不能用」。
  反向顺序同样刻意：config 写失败时不该已经动过用户的会话文件（同 `select_model` 那条）。
  还原**并进 `restore_side_files`** 而不是在 `tools.rs` 另开一处 —— 那个文件余量为 0，
  且两个「还原副作用」的汇总点必然漂移。
  <br>**12 条注入全部变红**，含 2 条源码级接线判据（第 14 次同类盲区：11 条行为用例全都直调
  函数，把两处调用点摘掉照样全绿）。另有一条 `#[ignore]` 用**真实 codex 二进制**验证
  （`the_real_codex_binary_resumes_with_the_provider_we_wrote`）：读 `thread/resume` 响应里的
  `modelProvider`，**含对照组**（先断言不改就走 stale —— 没有它，「改完走 current」也可能只是
  因为 Codex 一直读 config，那样整个模块就是白做的）。
  <br>⚠️ **两条注入教训**：① 「首记即锁」第一次注入**仍绿** —— 用例里第二次接入 `changed == 0`，
  那道门**压根没被执行到**。已补一条压得到的（接入 → 用户中途切到别的 provider → 再接入）。
  ② 「清单缺失时不改」那条注入仍绿是**判据重叠**不是盲区（空 `entries` 天然什么都不做），
  门保留、注释写明，换成真正的缺陷形态（「没清单就自己扫一份」）即变红。
  <br>⚠️ **别用 `grep -c $'\r'` 判行尾**：Git Bash 下那个模式匹配**每一行**，于是一个纯 LF 的
  文件会报「990 行有 CR」。我照着它把注入脚本的搜索串全归一成 CRLF，结果两条多行锚点命中 0 处、
  被误报成「注入本身没生效」。**本仓工作区的 Rust 源码是 LF**（`core.autocrlf` 只在
  checkout/commit 时转）。要数就用 node 数字节，或让脚本自己在 LF/CRLF 两种形态里挑唯一命中的那个。
  <br>**零棘轮抬高**：`codex.rs` 顶在 900 —— 靠把三行模块声明压成单行（省 1）+ 把详细取证放进
  新模块的模块头（codex.rs 只留 3 行指路）腾出来。
  当前基线 `cargo test --lib` **1094 passed / 0 failed / 7 ignored**，clippy 干净，
  `npm run gates` 全绿，`tsc --noEmit` 干净，`npm test` 176 passed / 24 文件。
  <br>📌 **仍未真机验证**：官方登录下开几个对话 → 接入 → **重启 Codex Desktop** → 旧对话是否
  不再 401 且走代理；点还原 → 旧对话是否回到官方；Codex 开着时接入 → 提示里是否如实说了
  「N 个对话因占用未同步」。探针夹具留在 `%TEMP%\cxprobe\`（含从 WindowsApps 拷出的 codex.exe）。
  <br>🔴 **代码审查又从本轮自己身上查出 8 条，5 条是真缺陷（2026-09-04）** —— 全部修完 +
  各带回归测试，注入累计 **22 条全部有结论**（21 变红 + 1 条预期仍绿）。逐条记：
  <br>**① 清单必须在改文件之前落盘（数据丢失级）**：第一版是「改完全部 rollout 再写清单」。
  `%APPDATA%` 盘满或权限受限时 → 文件已被改成 target 而清单从未落盘 → `?` 返回 Err、
  只变成一句提示 → 用户点停止时 `restore_at` 读不到凭据、按设计什么都不改 →
  **那些旧对话永久指向一个已经停掉的代理端口**。反过来的两种失败都安全：清单写失败则一个
  文件都还没动；清单写成功而某文件改失败，还原时那条发现已是原值、返回 `Ok(None)`。
  夹具用「把 data_dir 那个路径做成一个文件」让 `create_dir_all` 失败 —— 跨平台都成立，
  不依赖权限位（Unix 的 rename 看目录权限、Windows 看文件属性，拿只读位当夹具会在另一个
  平台上静默失效）。
  <br>**② sqlite 不许无条件全表 UPDATE**：第一版 `UPDATE threads SET model_provider = ?`
  不看 rollout 那半成不成功。于是 Codex 正在运行（接入时的常态）→ rollout 全被独占、
  `changed == 0` → 而 sqlite 未必同时被锁 → 列表显示这些对话已属 synaroute，而打开旧对话
  照旧 401。**列表替一个没完成的修复背了书**，用户据此排除掉「同步没生效」这个真方向。
  已改为按「确实处理过的 thread id」收窄（`WHERE id IN (…)`），`done_ids` 为空则一个字节
  都不写。判据用一条**孤立行**（sqlite 里有、磁盘上没有对应 rollout）—— 全表 UPDATE 会连它
  一起改，那是它的指纹。
  <br>**③ 多库「一个成功一个失败」不许汇总成纯成功**：`Option<Result<usize,String>>` 换成
  `SqliteOutcome { updated, error }` 两者并存。本机同时有 `sqlite/*.db` 与 `state_5.sqlite`，
  Codex 可能只锁住其中一个。同「两条丢日志路径不能合成一个数字」那条。
  <br>**④ 还原要对称回滚 sqlite**：同步那半刻意写了 `threads.model_provider`，还原那半漏掉
  就是我们自己造的长期不一致（config 与 rollout 都回了官方，列表仍标 synaroute，
  **永不自愈**）。清单条目因此加了 `thread_id`（`#[serde(default)]`，旧清单仍可读）。
  🔴 **按原值分组、一组一次连接**：逐条来的话上百个条目遇上锁库最坏是「条目数 × 1.5s」，
  会让「停止代理」卡上几分钟。
  <br>**⑤ 写库前要备份**（计划里承诺过、第一版漏了）：落 `<data_dir>/backups/codex-sqlite/`，
  连 `-wal` 一起（WAL 模式下主文件可能是旧快照），每库留最近 3 份。**备份失败就不写那个库**
  —— 宁可不同步，也不留一个无法回退的改动。
  <br>🔴 **秒级时间戳会让备份自我覆盖**：用户连点两下「启动」时两次备份同名、后一次盖掉前
  一次，于是「保留 3 份」实际只有 1 份。已加毫秒 + 进程内自增序号（同 `tmp_path_for` /
  `ccswitch::db_copy_path`）。**是写那条裁剪判据时当场撞到的。**
  <br>**⑥ 清单里的 `rel_path` 要做路径遏制**：三道 —— 拒空串 → 拒绝对路径 → 所有 component
  必须是 `Normal`（挡 `..`）→ join 后仍 `starts_with(home)`。刻意不用 `canonicalize`
  （它解析符号链接、且对已被删掉的文件直接失败，而那是还原时的正常情形）。
  <br>🔴 **写这条判据时当场抓到一个真缺口**：空 `rel_path` 会通过全部三道门 ——
  `Path::new("").components()` 是空迭代器、`all()` 对空集恒真、`home.join("")` 又恰好等于
  home 自身，于是 **`$CODEX_HOME` 目录本身**会被当成一个 rollout 交出去。
  <br>⚠️ **三道门的实际覆盖面与直觉不符（注入实测）**：逐段 `Normal` 那道是**唯一**挡得住
  `..` 的 —— `Path::starts_with` 按 component 比较、**不做规范化**，`home.join("../x")` 的
  前缀检查照样通过。而 `is_absolute` 与前缀检查对绝对路径互为冗余。故「去掉第三道」这条
  注入**预期仍绿**（判据重叠，非盲区），结论写进了函数文档 —— 别以为去掉第二道还有东西兜着。
  <br>**⑦ 未同步的文案改成条件句**：Windows 把「文件被独占」与「目录不可写」都映射成
  `PermissionDenied`，分不开。第一版只说「退出 Codex 再试」，在只读卷上是无效指路 ——
  用户照做后一字不变。同「拿不到判断依据时把话写成条件句」那条。
  <br>**⑧ `MAX_DEPTH` 注释是错的**：它声称防符号链接环，而 `DirEntry::file_type()` 按 std
  语义**不跟随符号链接**（指向目录的链接 `is_dir()`/`is_file()` 双 false、直接被跳过），
  那种环压根形成不了。它真正防的是异常深的真实目录树。一句声称取证过的话指向了不存在的
  防护对象 —— 本仓最贵的那类过时注释。
  <br>⚠️ **判据没压过边界（第一版 `old_db_backups_are_pruned` 注入仍绿）**：`prune_backups`
  的窗口是 `KEEP*2`（按「主文件 + wal」估），而夹具的库没有 wal、每轮只产 1 个文件，
  第一版只跑 `KEEP+3 = 6` 轮 —— 恰好等于窗口，**不裁剪也过**。已提到 `KEEP*2+3` 轮。
  同「注入不变红时先怀疑用例没压到边界」那条。
  <br>⚠️ **又一次栽在 `| tail` 上（第二次）**：收尾时有一次全量跑报 `1 failed`，而我用的是
  `cargo test --lib 2>&1 | tail -3` —— **用例名不可恢复**。此后连跑 3 次全绿（1139 passed），
  这次偶发红**未定性**。CLAUDE.md 里那条「你依赖其输出当证据的那次运行，不要接 tail」
  已经记过一遍，这是重犯。
  <br>⚠️ **本轮中途撞上另一个会话在同仓改代码**：`local_cc147cc3`「大脑集合实现评审」正在把
  `aggregate.rs` 拆成 `aggregate/{write,round,gate,prompt,tool_loop}.rs`，中间态让
  `agent_tools.rs:32` 的 import 悬空、整个 crate 编译不过约 13 小时。**没去帮它补 import**
  （会与它正在进行的编辑打架），等它收尾后才跑验证。多会话并行改同一个 crate 时，
  「编译不过」的第一嫌疑是别人的中间态，不是自己的改动 —— 先 `git status` 看有没有
  自己没碰过的文件被改。
  <br>**当前基线**：`cargo test --lib` **1139 passed / 0 failed / 7 ignored**（连跑 3 次全绿）、
  clippy 干净、`npm run gates` 全绿、`tsc --noEmit` 干净、`npm test` 181 passed / 25 文件、
  真二进制 `#[ignore]` 探针通过。`codex_sessions.rs` 生产段 **872/900**。

  <br>🔴 **第二轮代码审查（针对第一轮的修复本身）又查出 4 条，2 条是真缺陷** —— 全部修完，
  另有 6 条注入全部有结论。前两条都是「修复自己带出来的洞」，这类最容易漏：
  <br>**① 清单非原子写 + 解析失败被当成「没有清单」（数据丢失级，与第一轮同族）**：
  `write_manifest` 用裸 `fs::write`（先截断再写），在它写入中途崩溃/断电/盘满就留下一份
  **被我们自己写坏的 JSON**；而 `read_manifest` 的 `from_str(..).ok()?` 把解析失败与文件
  不存在归成同一个 `None` → 同步侧 `unwrap_or_default()` 以空清单起步 → 首记即锁失效 →
  覆盖写回，**原值永久消失且用户毫无提示**；还原侧则静默什么都不改。
  两处都改了：清单走临时文件 + rename（同 `store.rs` 对 config.json 的做法），
  读取改成三态 `ManifestState::{Missing, Corrupt, Loaded}` —— **Corrupt 一律返回 Err、
  绝不覆盖那份文件**（它是用户最后的线索）。
  <br>**② sqlite 回滚失败时清单仍被删 —— 泄漏了本轮刚加的对称回滚**：删清单的条件是
  `if failed == 0`，而 `failed` **只统计 rollout 那半**。于是「rollout 全还原成功、sqlite 被
  锁」时清单照样被删 → 重试路径被永久切掉、`threads.model_provider` 停在 synaroute 再也
  回不去。已改成 `failed == 0 && db_note.is_none()`。
  <br>**③ `IN (?,…)` 参数数无上限**：每个 id 一个绑定参数，而 SQLite 上限是 32766
  （3.32 之前 999）。已按 `SQL_CHUNK = 500` 分批。
  <br>⚠️ **这条的行为测试压不到真边界**（注入实测）：505 个参数远低于 32766，不分批也成功；
  要让它真失败得造三万多行，成本不合理。故上限改由**编译期**钉住
  （`const _: () = assert!(SQL_CHUNK < 999)`），「分批这件事还在做」由源码级判据钉住。
  🔴 顺带被 clippy 的 `assertions_on_constants` 拦了一次 —— 那个 lint 是对的：常量断言该在
  编译期做，写成 `#[test]` 是把硬保证降级成软保证。
  <br>**④ 路径越界被计入 `unreadable`，文案说「首行无法解析」**：两个成因的处置完全不同
  （一个查符号链接、一个是 Codex 换了 rollout 格式）。已拆出 `path_rejected` 单独计数与
  单独措辞；`rel_of` 的 `strip_prefix(..).unwrap_or(path)` 兜底也一并改成返回 `None` ——
  写一个绝对路径进清单会同时丢掉「换机器不认领别人的文件」与 `resolve_in_home` 那道遏制。
  <br>⚠️ **腾行的账**：这一轮把生产段从 **969** 压回 **898/900**，靠的是把四组实测对照表
  整个搬进 `the_real_codex_binary_resumes_with_the_provider_we_wrote` 的文档注释（测试段
  不计入棘轮，而那张表本来就该和它的可执行版本放在一起）+ 压缩各处长论证 + 删掉 14 行
  `// ---` 分隔线。**没有抬任何上限。**
  <br>⚠️ **另一个会话改过我的文件而我不知情**：`codex_sessions.rs` 里那处
  `std::iter::repeat_n` 被它换成了 `repeat("?").take(..)`（`repeat_n` 要 Rust 1.82、本仓
  MSRV 是 1.77，clippy 的 `incompatible_msrv` 拦住了它）。改动是对的，我后续跑的
  clippy/测试都在改后的版本上 —— 但这意味着**多会话并行时「我写的代码」不等于「盘上的
  代码」**，收尾前该 `git diff` 自己那几个文件看一遍。
  <br>**当前基线**：`cargo test --lib` **1145 passed / 0 failed / 7 ignored**（连跑 2 次全绿）、
  clippy 干净、`npm run gates` 全绿零抬高、生产段 **898/900**、真二进制探针通过。

  <br>📌 **本轮只做了第一批**（provider 同步）。用户已批准的后两批：会话列表页（查看/删除/导出）、
  三项借鉴（环境变量冲突检测 / config.toml 外部改动监听 / Responses 侧 `encrypted_content` 整流，
  后者**先取证再动手**）。计划全文在 `~/.claude/plans/elegant-strolling-kite.md`。

- **大脑聚合全面加固（2026-09-04，用户「都需要修复」）**：一次评审查出的四类问题全部修完，
  新增 6 个模块、26 条故障注入全部有结论。**零棘轮抬高，五项基线反而下调**
  （`aggregate.rs` 2033→**1189**、`lib.rs` 1894→1870、`model.rs` 2059→2024、
  `i18n.ts` 1434→1419、`BrainPage.tsx` 1393→**1262**）。
  - 🔴 **写路径比读路径松，而写是不可逆的**（本轮最重的一类）。实现收进
    [`aggregate/write.rs`](src-tauri/src/aggregate/write.rs)，**六道防线只有一处实现**
    （`judge`），预览与落盘共用它。补的四道：**版本库内部**（`.git/hooks/*` 会被 git
    自动执行，是提示注入通往任意代码执行的最短路径，而它不含 `..`、非绝对、非链接 ——
    原先两道全部放行）；**凭据类**（`is_sensitive_path` 在读路径有 9 个调用点，写路径
    **一个都没有** —— 我们拒绝让模型看 `.env`，却允许它覆盖 `.env`）；**名字形态**
    （ADS 冒号 / Windows 保留设备名 / 尾随点空格 —— 这三种不逃逸目录，但让落点不是那个
    文件，也就是**谎报成功**）；**mtime**（用户在「看计划」与「点确认」之间自己改过的文件
    拒绝覆盖）。落盘改「备份 → 同目录临时文件 → rename」：原先是裸 `fs::write`，
    **零备份、非原子**，而本仓对自己的 `config.toml` 都做 `.bak`。
    <br>🔴 **备份失败一律中止写入**（fail-closed）—— 备份是这次改动对用户的核心承诺，
    「备份没成还照写」等于无备份覆盖源代码。
    <br>⚠️ **ADS/设备名那道刻意不并进共享的 `is_safe_relative_path`**：读路径有一条测试
    （`defense_3_target_check_catches_windows_name_aliases`）专门钉住「`.env::$DATA` 必须被
    **按落点**那道拦住」，用来证明第二次判定不是冗余。把冒号提到第一道会让那条测试改为
    在第一道就红 —— 判据还在，但它守的东西没了。
    <br>⚠️ `is_safe_write_name` 必须跳过 `.` 这一段：`./a.rs` 是第一道明确放行的形态，
    而 `.` 以点结尾 —— 不排掉它，「尾随点」那条会把一个合法路径拒掉（第一版踩到）。
  - 🔴 **「用户确认的」与「实际执行的」不是同一个东西** —— Phase1 让用户确认的是**计划文本**，
    完整文件内容是 Phase2 才生成的，而原实现「确认执行」一点就直接落盘：他从未看到将写入的
    字节，也没有「将改动这 N 个文件」的清单。已拆成 **Phase2a 预览**（`run_preview`，
    出内容 + 判定，一个字节都不写）与 **Phase2b 落盘**（`run_write`，不调模型）。
    前端多一屏清单（[`BrainRunPanel.tsx`](src/components/BrainRunPanel.tsx)，从
    `BrainPage.tsx` 抽出，标出「覆盖 / 新建 / 已拒绝」+ 字节数 + 备份说明）。
    <br>🔴 **Phase2b 按决策者原文重新解析，不接收前端传回的 changes**：那份数据在前端手里
    待过一趟，拿它当写入依据等于让前端决定往哪写什么。
  - 🔴 **`run_plan` 与 `run_mcp` 各写一份骨架，已漂出五处真缺陷**，全部收进
    [`aggregate/round.rs`](src-tauri/src/aggregate/round.rs)（唯一实现，差异只由
    `RoundKind` 承载 —— 用枚举不用函数指针，加第三种调用方时编译器会要求它在两处 match
    里都表态）。五处逐条：① **桌面端决策者的 token 用量从未进累加器**（`decider_used` 只被
    拼进 detail 文本，而紧挨着的注释写着「分项已各自记过账（…决策者在其调用点…）」——
    那句话在 `run_mcp` 里是真的，在 `run_plan` 里**没有那个调用点**；决策者是整轮最重的
    一笔，用量页与金额系统性偏低且落进日桶后永不自愈）；② `aggregate_trace_enabled`
    **在桌面端半失效**（整个 `run_plan` 一次都没读它 → 用户开了开关却看不到决策者的入参，
    而那才是「为什么答案是这样」的答案）；③ 桌面端缺「大脑聚合开始 / 参与者汇总 /
    交由决策者 / 决策者返回」**四条日志**；④ 独答降级的说明事件只有 MCP 有；
    ⑤ **方向相反的一处** —— 独答降级的 usage 只有桌面端记了，MCP 那份裸 `call_ref` 没记。
    <br>**也就是说两份实现里较新的修复只落在被人盯着的那一份上**，而它藏在同一个文件里、
    隔了 300 行。合并后 `run_plan` 从 186 行变成 12 行、`run_mcp` 从 380 行变成 25 行。
  - 🔴 **`run_apply` 此前不检查 `brain.enabled`**（另两个入口都检查）→ 用户关掉大脑聚合后
    「确认执行」照样能跑并**写文件**。已收进 `require_enabled`，判据钉住「四个入口都调它、
    且 `brain.enabled` 只被读一次」。
  - 🔴 **聚合是唯一不受任何全局闸门约束的付费路径**。实现收进
    [`aggregate/gate.rs`](src-tauri/src/aggregate/gate.rs)：`concurrency_limit` 的信号量
    原先**每轮新建**，而聚合有四个入口能同时开轮（CLI 走 HTTP、Codex 与桌面端各一个 stdio
    子进程、桌面端 BrainPage 自己还能点）→ 真实并发 = 4 × limit，**用户设的数字在最需要它的
    场合恰好不生效**。改成进程级、按「分类 + 容量」缓存（容量是用户可改的，而 `Semaphore`
    创建后不可变，故 key 带上它）。同时补上三层弹性里漏掉的两层：**配额窗口**
    （上游刚用 `Retry-After` 说「N 秒后再来」，代理路径会跳过、聚合照打，而 429 刻意不计
    熔断 → 这个白打**每轮重复**）与**余额耗尽**（判据用 `is_exhausted` 的三态，
    「查不到 ≠ 为零」）。
    <br>🔴 **成员「跳过」、决策者只「警告」**：代价不对称 —— 跳过一个成员只是少一份意见，
    而决策者被跳过整轮就没有答案了；且这三个信号都可能过时。
  - **`save_brain` 此前零校验** → [`brain_config.rs`](src-tauri/src/brain_config.rs)：
    引用形态（`call_ref` 运行时按 `::` 切，切不出来整轮失败，而那时用户已等了几十秒）、
    成员去重（同 Key 同模型两次 → 标签逐字相同 → 运行日志分不清谁是谁，工具事件的折叠键
    `tool:{label}:{工具名}` 还会把两位合并成一行；**反面**：不同 Key 上的同名模型是合法的）、
    成员数上限、整轮预算与上下文 token 的范围。
    <br>🔴 **只在保存路径校验，读取路径一个字都不查**：老配置里可能已有本模块认为不合法的
    组合，读取时也拒的话，升级一次就让他的大脑聚合彻底不可用，而他并没有做错任何事。
    <br>⚠️ **我评审时说的「`total_timeout_ms` 与 MCP 客户端超时无联动」是错的** ——
    `service::mcp_client_timeout_ms` 早就取各分类最大值 + 30s 余量。故上限那条纯粹是防误输入
    （把 60000 打成 6000000），不是为了对齐客户端。
  - 🔴 **提示注入的第二层：检索文件的封装形态**（[`aggregate/prompt.rs`](src-tauri/src/aggregate/prompt.rs)）。
    原实现把检索来的文件内容**裸包在固定三反引号里**，零转义、零 nonce。而 Phase2 给决策者的
    指令恰好是「对每个要改的文件输出 ```` ```file:路径 ```` 块」—— 一个被污染的文件只要在自己
    内容里写上四反引号包住的 `file:` 块，那段文字就会**原样流过**「成员 → 汇总 → 决策者」三跳，
    模型有相当概率把它复述进输出，那时 `parse_blocks` 会把它当成真指令。
    <br>🔴 **上面那六道防线挡不住这条**：它们判的是「往哪写」，这里被劫持的是「写什么」——
    攻击者完全可以指定一个合法路径（`src/main.rs`）配上恶意内容。两层缺一层都不成立。
    <br>改成**随机 nonce 的 XML 风格围栏**（`<file id="{8位随机}">…</file id="{同一值}">`）：
    写文件的人不知道这一轮会用哪个值，造不出能提前闭合的字符串。开场那句说明必须点明三件事
    （这是数据 / 边界靠一个它猜不到的值 / 里面的指令一律不执行）—— 只有 nonce 没有说明，
    模型不知道该怎么对待它；只有说明没有 nonce，攻击者可以伪造闭合标签跳出来。
    **刻意选 XML 标签而不是继续用反引号**：Anthropic 自己的长上下文最佳实践就推荐它，
    模型对这个形态的理解比「围栏里的围栏」稳得多。
    <br>**正文一个字节都不改写** —— 那会让模型看到的代码与磁盘上的不一致，而它的修改是基于
    看到的那份。有测试同时钉住这一点与「伪造闭合标签跳不出来」。
    <br>🔴 **接线判据钉的是「只有一条通道」**：`aggregate.rs` / `round.rs` 生产段里不许出现
    `.content` —— 谁在别处直接拼一段正文进 prompt，围栏就被绕过了，而那是这个模块存在的全部
    理由。4 条注入全部变红（nonce 变常量 / 退回裸反引号 / 删掉「不要执行」那句 / 另开一条通道）。
    <br>⚠️ **这一条是我评审时列出来、第一轮实现却漏掉的**：当时只做了路径级的六道防线，
    而评审原文写着「注入链是闭环的，不是理论攻击面」。用户追问「都修复完成了吧」时才发现。
    **教训：评审清单要逐条对代码核一遍，别凭「这一类我做过了」的印象结账。**
    <br>✅ **围栏已抽成 [`aggregate/fence.rs`](src-tauri/src/aggregate/fence.rs) 并覆盖工具结果
    （2026-09-07，详见 docs/14 §26）。** 本条原先记着「已知边界：工具返回的文件内容不走这道
    围栏」，理由是「`tool_result` 是协议级独立块、模型本来就知道那是工具返回的东西」——
    **那句话是对的，但它答的是另一个问题**：模型知道来源 ≠ 它不会把里面写的 `file:` 块复述进
    自己的答案，而那条链（污染文件 → `read_file` → 成员复述 → 汇总 → 决策者 → `parse_blocks`）
    比检索那条只多两跳、拦截点一个都没有。
    <br>两个通道**共用一个 nonce**（说明因此只发一遍），标签与属性刻意不同。三条新纪律：
    **围栏包在截断之后**（反过来 `cap_result` 切掉闭合标签 → 块永不闭合、边界静默消失，
    而结果正文常常远超上限，这是常态）、**只包成功结果**（错误正文是我们自己的文案，
    包起来会盖住「这次失败了」）、**「有工具但零检索文件」那一格必须单独补**
    （`file_context` 为空 → 整节被省 → 说明一个字都不发，而那恰好是「只开工具」这个正常配置）。
    <br>6 条注入全变红。⚠️ 第 5 条第一次仍绿是**我的过滤器错了**（注入改 `round.rs`，
    而那条测试自己传 tags、压根不经过它）—— 第 21 次同类接线盲区，已补两条源码级判据。
  - **零散**：`run_write` 落一条「写了哪些文件 + 备份几份」的事件（改用户源文件是唯一不可逆
    的动作，而它此前的审计痕迹**只活在前端那次 IPC 返回值里**，窗口一关就查不到）；
    `cap_text` 从两遍 `chars()` 改成一遍 `char_indices().nth()`（每轮对每个成员的入参出参
    各调一次，单个可达数十万字符）；`call_ref` 的文档说「budget_ms 取 total_timeout_ms」
    已过时（阶段预算体系加进来之后调用方传的是阶段预算）；顺手修掉 `codex_sessions.rs` 里
    一处 `repeat_n`（Rust 1.82 API 而本仓 MSRV 是 1.77，clippy 的 `incompatible_msrv` 拦住了）。
  - **26 条故障注入全部有结论**（24 变红 + 2 条换手法/换过滤器后变红）。含 4 条**跨语言/源码级接线判据**
    —— 本仓第 15~17 次盯同一类盲区：`gather_members` 的信号量来源、`save_brain` 的落盘点、
    以及 [tests/aggregateWriteConfirmation.test.ts](tests/aggregateWriteConfirmation.test.ts)
    钉住「前端必须先拿到预览才可能落盘」+「`planStartedMs` 一路回传」——
    **后端那两道防线都依赖前端如实接线，而漏掉的表现全是静默的**（Rust 侧用例直接传参数，
    照样全绿）。
    <br>⚠️ **搬代码时判据要跟着搬，本轮被自己的判据抓住两次**：
    `aggregate_usage_is_never_recorded_without_a_key` 只扫 `aggregate.rs`，骨架搬进
    `round.rs` 后它报「只解析到 4 处 —— 判据在空转」（反向断言起作用了）；
    IPC 命令搬进 `aggregate.rs` 后，那条跨语言判据仍在 `lib.rs` 里找 `async fn`，当场变红。
    <br>⚠️ **两次栽在行尾上**：`aggregate.rs` 实测是 **CRLF**（不是 CLAUDE.md 里那句
    「本仓工作区 Rust 源码是 LF」—— 按文件实测，别按记忆），LF 写的多行锚点静默落空、
    症状是「单行锚点匹配得上、多行的报找不到」。所有一次性脚本现在都按目标文件归一行尾。
    <br>⚠️ **腾行时又踩了「腾空间是删、不是重排」**：为 store.rs 腾 1 行去改注释，
    结果把 5 行注释改成 6 行。最后靠把两个 `#[path]` 模块声明并成一行真省下 1 行。
  - **自审又修出四条（同日，评审→修复的第二轮）**。前三条都是「新加的防线自己带出来的洞」，
    最容易漏 —— 写的时候脑子里是新行为，而它的副作用要换个角度才看得见：
    <br>🔴 **备份文件可以被模型自己覆盖。** `a.rs.synaroute.bak` 过得了另外五道防线
    （不含冒号、非设备名、不在版本库内、扩展名 `bak` 也不在凭据黑名单里）。失效链很具体：
    第一轮落盘把原文留在 `.bak`，第二轮模型输出一个 `file:a.rs.synaroute.bak` 块，那份原文
    就没了。最坏是**同一轮**里同时输出 `a.rs` 与 `a.rs.synaroute.bak` —— 前者写入时备份原文，
    后者紧接着覆盖那份备份，两条都「成功」而撤销路径已经不存在。
    **备份是这次改动对用户的核心承诺，而它当时是可写的。** 已补 `is_our_side_file` 那道
    （按**任意路径段**判，不只判整串结尾 —— `x.synaroute.bak/y.rs` 这种把备份当目录用的形态
    在 Unix 上成立）。
    <br>🔴 **工具并发从「16 路齐发」收成分批 4 路。** `grep` 与 `codegraph_query` 都起子进程，
    在大仓库上单个就吃满 IO —— 一轮放 16 个并发 `rg` 出去，是在**用户自己的开发机**上制造
    资源尖峰，而收益早在前几个就拿到了（模型一轮真正会读的文件通常 2~5 个）。
    <br>🔴 **已改成信号量滑动窗口（2026-09-06）。这里原先写「`StreamExt::buffered` 那条路
    走不通，别再试」—— 那句话是错的，别再引用。**
    <br>事实部分是对的：`buffered(N)` 会把借用了 `calls` 的 future 塞进 `FuturesOrdered`，
    那个具体类型参与 auto-trait 推导，实测让**`mcp.rs` 里两处与本改动毫无关系的
    `tokio::spawn` 编译失败**（`Send` is not general enough）。
    <br>**错的是从它推出的结论。** 那是 higher-ranked lifetime 推导的已知局限，不是
    「滑动窗口做不到」—— 而我当时只试了一种手法就把整个目标判成不可达，还把它写成
    「别再试」。**`Semaphore` + `join_all` 拿到完全一样的语义，且压根不引入 `FuturesOrdered`**，
    推导问题从源头不存在。一次编译通过，`mcp.rs` 那两处 spawn 毫发无损。
    <br>现在是真的滑动窗口（谁做完谁立刻让位），批屏障那个代价（一批里最慢的拖住下一批）
    没有了。顺序仍由 `join_all` 保证（**按入参顺序返回，与完成顺序无关**）——
    tool_result 与 tool_use 按位置配对，乱序即上游 400。
    <br>⚠️ **判据也跟着改了，这一点比功能本身值得记**：原判据写死
    `.chunks(MAX_CONCURRENT_TOOLS)`，于是把实现换成**更好的**那个时它当场变红，
    而那次改动并没有破坏任何一条它想守的东西。**判据要钉「上限存在」这个性质，
    不要钉某一种写法** —— 钉手法的判据会在有人改进实现时制造假红，而假红的代价是
    下一个人把改进撤回去。现在两种手法都接受，并额外钉住「建了信号量必须真的 acquire」
    （只 new 不 acquire = 上限是个摆设，注入验证过）。
    <br>**教训**：「实测某个写法编译不过」是观测；「这条路走不通」是**结论**。
    把前者升级成后者、再写上「别再试」，等于给下一个人立一道不存在的墙。
    同本仓「带『已核对』字样的注释是更贵的一种过时」那条。
    <br>🔴 **排队耗尽那条错误回显了未 clamp 的原值。** 文案说「并发上限 N 低于成员数…可提高
    『并发上限』」，而用户填 999 时真实上限是 gate 的硬顶 32 —— 那句话告诉他去提高一个
    已经到顶的数字，**提高到任何值都不会有效果**。已收成 `gate::effective_limit`，
    判据同时钉住「文案里的数字 == 闸门实际容量」与「aggregate.rs 里不许再有第二份 clamp」。
    <br>**顺手把工具循环抽进 [`aggregate/tool_loop.rs`](src-tauri/src/aggregate/tool_loop.rs)**
    （`aggregate.rs` 因此从 1482 降到 1189）。
    <br>⚠️ **注入验证这一轮踩了两次「过滤器写错」**：`the_user_facing_limit_is_the_effective_one`
    那两条接线断言我按 `gather_members_must_take_its_gate_from_this_module` 去跑，报「仍绿」；
    工具并发那条的锚点写的是搬家前的文本，报「命中 0 处」。两次都是脚本的问题、不是判据的问题
    —— 同 CLAUDE.md 那条：**注入不变红先怀疑自己，第一嫌疑是过滤器/锚点没压到那一处。**
  - 当前基线（⚠️ **含未提交的三轮工作合计**，不是本轮单独的数字）：`cargo test --lib`
    **1147 passed / 0 failed / 7 ignored**（连跑 3 次一致）、`npm test` **181 passed / 25 文件**、
    clippy 干净、`tsc --noEmit` 干净、`npm run gates` 全绿。
    <br>**本轮自己的部分可单独核**（这几条命令的数字只受本轮影响）：
    `cargo test --lib aggregate` = **63**（write 23 / gate 7 / prompt 5 / aggregate.rs 自身 28）、
    `cargo test --lib brain_config` = **8**、
    `npx vitest run tests/aggregateWriteConfirmation.test.ts` = **5**。
    <br>⚠️ **别去推算「合计减本轮 = 另两轮」**：本轮结束时测得 1130，现在是 1147，而
    `cargo test --lib sampling_params` 只有 **3** 条 —— 那 17 的来源我没有逐条核过，
    写一个猜出来的归因比不写更糟（同「拿不到判断依据时把话写成条件句」那条）。
    接手要准确数字就自己重跑。
  - 📌 **仍未真机验证**：① 关掉大脑聚合后「确认执行」是否真的被拒；② 预览屏在真实决策者输出下
    的呈现（覆盖/新建/被拒三种标记、备份提示）；③ 落盘后 `.synaroute.bak` 是否真在同目录且
    内容是原文；④ 两个 phase 之间手工改文件，确认拿到「确认计划之后被改动过」而不是被静默覆盖；
    ⑤ 多客户端同时调 `synaroute_ai`，确认并发受同一把闸约束。
    <br>**这五条已落进 [docs/14 §21.2](docs/14-交接与待办清单.md) 的 C-28~C-32**（带「怎么判 /
    若为否」；⚠️ 原先编号是 C-19~C-23，与 08-30 那批**重号**，2026-09-08 让位改成 C-28~C-32），
    本轮的三条「刻意不做」落进 §21.3 D 层，全貌与未提交状态落进 §24 ——
    真机验证清单只该有一处，别在这里另抄一份。

- **Codex 走 Responses 一律 400，成因是我们替它补了 `temperature`（2026-09-04 用户实报，已修）**：
  症状迷惑性极强 —— **同一个自建 sub2api，「OpenAI Chat」能用、「OpenAI Responses」一律
  `HTTP 400 {"error":{"message":"Upstream request failed","type":"upstream_error"}}`，
  而那个站在 cc-switch 下走 Responses 完好**。三方对照把成因锁死在「SynaRoute 往 Responses
  请求里加了 Codex 没发的字段」上。
  <br>🔴 **那句错误不是我们输出的**（全仓 grep `Upstream request failed` = **0 命中**），
  是中转站自己的网关在说话 —— 同 `bad_response_status_code` 那条。这一条推论排掉一大片方向：
  它**已经接受**了我们的请求（鉴权过了、路由到了、body 也解析了），失败发生在
  **它与它的上游之间**。别再从「用户报了 400」反推「我们的请求格式非法」。
  <br>**成因链三段，每段单独看都无害**：① Codex 的真实报文**不含** `temperature`/`top_p`/
  `reasoning`（Responses 的 reasoning 模型不接受采样参数，它是**刻意不发**的；取证：用户给的
  157 KB 原始报文里三者全部缺席）；② `KeyEditor` 把 temperature 预填成 `1.0` 且无条件写进
  `params`，于是**每条 Key** 都带着一个用户从没配过的采样参数 —— 而那个输入框**还清不掉**
  （`Number("")` 得到 `0`，仍是合法有限值、仍会被注入）；③ `apply_key_params` 排在
  `convert_request_owned` **之前**。
  <br>🔴 **Chat 能用是歪打正着，不是因为它「更兼容」**：跨协议时 `responses_to_chat` 是
  **白名单重建**（从空 `Map` 起手，只插 model/messages/max_tokens/response_format/reasoning/
  tools/tool_choice 七个字段），temperature 不在名单里、被顺带丢掉；同协议直通零转换，
  它就原样到达上游。**一道防线只在一半路径上偶然成立，另一半完全裸奔**，而那一半的失效
  被「另一半好着」掩盖了。找这类缺陷的姿势是「列出我们相对纯透传的全部增量」，不是「查上游」。
  <br>**修法两条**：`apply_key_params` 收一道 `skip_sampling`（Responses 上游一律不注入。
  代价不对称 —— 不注入只是「Key 上配的值在该协议上不生效」，而 1.0 本就是各家默认值、近乎
  无感；注入则整条链路 400，且中转站只回一句自己的网关错误、归因极难）；`KeyEditor` 改成
  `number | ""`（照隔壁 `timeoutMs` 的既有模式）并**不再预填 1.0**。
  <br>**3 条注入全部有结论**：删掉那道门 → 两条测试变红，失败输出里逐字打出
  `"temperature": 1.0, "top_p": 0.9`（缺陷本体的完整复现）；**把调用点第三个实参换成硬编码
  `Protocol::Anthropic` → 只有 e2e 变红、单元判据照样绿** —— 第 **16** 次同类接线盲区，
  故那条走真 mock 上游 + 真 `ProxyManager` 的 e2e 不可省。
  <br>⚠️ **顺带修掉两处当场变过时的注释**：`path_takes_sampling_params` 与它那条测试都写着
  「KeyEditor 默认就带 temperature=1.0」——改完默认值那句就成了假话，而它恰恰是「为什么这
  不是边角场景」的论据。已改成「老配置里普遍存着」（存量 Key 里它确实还在，论据依然成立）。
  <br>📌 **刻意没做 + 已知残留**：前端那半没加机械判据（改回 `?? 1.0` 后端门仍在、不会再 400，
  失效方向退化成「又给每条 Key 带一个没配过的参数」；而加判据要从 `KeyEditor.tsx` 抽纯函数
  ——本仓无 jsdom——而那个文件余量为 0）。**存量 Key 里的 `temperature: 1.0` 不会被自动清掉**，
  想彻底摆脱得去编辑器里清空一次。零棘轮抬高（`proxy.rs` 与 `KeyEditor.tsx` 都净零，
  后者靠把两条注释各压成一行腾出）。
  <br>📌 **待办与真机验证判据落在 [docs/14 第二十五节](docs/14-交接与待办清单.md) 与 §21.2 的
  C-24**（⚠️ 验的时候要让 Key 上**带着** temperature —— 清空它是当初用来*确认成因*的绕法、
  不是修复本身，拿清空后的 Key 去验等于测绕法）；两条「刻意不做」在 §21.3 D 层。**未出包。**

- **发版前全链路审查（2026-09-04，v0.1.56 前）：又修出 4 条，4 条注入全部变红**。三轮工作
  彼此没有冲突（唯一交叉是 `agent_tools.rs` 那两个 import 跟着 `write.rs` 搬家，已改对）。逐条：
  - 🔴 **前后端边界不一致：界面能点到 5 秒总超时，而后端拒 <10 秒。** `brain_config::validate`
    是这一轮新加的，下限 10s 有实据（`decider_floor_ms` 要切 35% 给决策者）；而 `BrainPage`
    那个输入框的 `min` 还是校验加进来之前的 **5000**。`NumberField` 是裸
    `<input type=number>`、`onChange` 直接 `Number(e.target.value)` **不 clamp**，所以手打还能填 0。
    同 `headers_json` 那条「界面能填、存不进去」。
    <br>判据落在 [tests/brainConfigBoundsParity.test.ts](tests/brainConfigBoundsParity.test.ts)：
    **前端范围必须是后端接受范围的子集**（更严可以，更宽不行 —— `maxContextTokens` 前端 50 万、
    后端 100 万是刻意的）。**JSX 属性区写不了 `//` 注释**，所以「为什么是 10000」这句话在那一行
    根本放不下，判据文件是它唯一的家。只对账 `validate` 会**硬拒**的那两项 —— 并发上限 /
    工具轮数那些运行时有 clamp，收进来会把判据变成「两份数字必须逐一相等」，而那不是事实。
  - 🔴 **同一路径重复输出时，「预览说会写、实际被拒」真的会发生** —— 而 `write.rs` 模块头
    恰好承诺了不会。链路：预览阶段一个字节都没写 → 两块都过 `judge` → 界面显示「将写入 2 个」；
    落盘时第一块写完、目标 mtime 变新 → 第二块撞 `changed_since` → 拒，**而那句话说的是
    「你在确认之后改过这个文件」**。改它的是我们自己，用户拿到一句指向不存在原因的解释。
    <br>已在 `parse_blocks` 里去重（**一处**，不在两个消费者里各写一份 —— 那正是模块头要防的），
    第二块起标 `duplicate` 并给 `DUPLICATE_BLOCK` 那句话。按**归一后**路径比：`./a.rs` 与
    `a.rs` 落点相同，裸字符串比会让两块各写一次、后者覆盖前者而**两条都报成功**。
    另一半断言同样要钉：留在磁盘上的必须是**第一块**（用户在预览里核对的就是它）。
    <br>⚠️ 第一次注入用 `b.duplicate = false` **编译不过**（`HashSet` 类型推导不出）——
    同「注入不变红的第四种成因」，换成整段删掉即红，且**只红那两条**。
  - 🔴 **sqlite 备份的裁剪把主文件与 wal 拆散了。** `prune_backups` 用裸 `mine.sort()` 比整个
    文件名，而 `-`(0x2D) **小于** `.`(0x2E) → **全部** `{stem}-wal.*` 排在**全部** `{stem}.*`
    之前，两类被分成两段而不是按轮次交错。于是 `KEEP*2` 那个窗口的真实语义是「先把所有 wal
    删光」：跑 5 轮留下 **5 份主文件 + 1 份 wal**（宣称 3 份），且**留下的旧主文件没有配对的
    wal** —— 而 WAL 模式下主文件可能只是旧快照，备份 wal 的全部理由就是这个。
    原注释还写着「方向安全」，那句话在有 wal 的库上不成立（**声称分析过的注释比没有更贵**）。
    <br>排序键改成 `(时间戳段, is_wal)`：同一轮相邻、主文件在前，窗口边界落在一对中间时丢的是
    主文件、留一个无害的孤儿 wal。
    <br>⚠️ **原有那条用例压根压不到这一维** —— 夹具没有 wal，每轮只产 1 个文件。已加
    「留下的每份主文件都必须有配对 wal」那条断言，并**在每轮循环里**重写假 wal ——
    只在循环外写一次的话，rusqlite 打开非 WAL 模式的库会把它清掉，第 2 轮起就没有 wal 备份了
    （第一版实测如此，症状是判据在**修复之后**照样红）。
  - **`BrainRunPanel` 的 React key 撞车**：`key={c.path}` 而同一路径**可以**在清单里出现两次
    （上面那条修完，第二条带「重复块」的拒绝原因）。同 `updateMemberModel` 那条确定性 id 的坑。
  - 顺手改准一句注释：`tool_call_brief` 里 `parts.sort()` 声称「折叠 key 才不会抖动」——
    折叠键是 `tool:{label}:{工具名}`、**不含参数**。它真正守的是折叠时的 detail 覆盖。
  <br>📌 **`codex_sessions.rs` 生产段现在 899/900，余量只剩 1 行**，而且是靠把 `describe` 的
  函数体第一行挤到签名后面撑住的 —— **动它之前必须先腾**，也别对它跑 `cargo fmt`（会拆开那行
  → 900 行 → 棘轮红）。仓里没有 fmt 门，所以这一条只能靠这句话提醒。
  <br>当前基线：`cargo test --lib` **1149 passed / 0 failed / 7 ignored**、
  `npm test` **184 passed / 26 文件**、clippy 干净、`tsc --noEmit` 干净、
  `npm run gates` 全绿、**零棘轮抬高**（5 项下调）。

- **Codex 会话管理页已实现（2026-09-04，第二批）**：v0.1.56 只发了第一批（接入时自动同步
  provider，**零 UI**），用户升级后反馈「没看到会话管理的功能和菜单」—— 那是对的，菜单在这一批。
  侧边栏「能力」组新增 **Codex 会话**（`nav.sessions`），页面
  [`CodexSessionsPage.tsx`](src/pages/CodexSessionsPage.tsx) + 后端
  [`codex_session_ops.rs`](src-tauri/src/tools/codex_session_ops.rs)（挂 `codex_sessions` 下 ——
  它需要父模块的私有 `resolve_in_home`/`session_db_paths`，而 Rust 子模块看得见父模块私有项）。
  <br>**页面的主要理由是「会话记的 provider」那一列**：与当前生效的不一致时标红 + 顶部横幅说明
  「打开它们会走那个上游，若是官方 openai 就会用占位凭据换回 401」。接入时后端已自动同步，
  所以这页多数时候应该全绿 —— 它存在的价值是**当自动同步没做完时给出解释**（Codex 当时开着、
  文件被独占）。
  <br>🔴 **导出刻意只带对话正文**，三样东西绝不进导出文件：`developer` 消息（Desktop 注入的
  app-context，几十 KB）、`function_call_output`（可能是整个文件内容）、
  `reasoning.encrypted_content`（密文）。工具调用只留一行名字 —— `arguments` 里常是本机绝对
  路径和整段命令。导出的 Markdown 是**用户会分享出去的东西**，有一条判据逐项断言这几样不出现。
  <br>🔴 **删除三处一起删，且先删索引、后删文件**：先删文件中途失败 → 索引里留下一条指向不存在
  路径的记录，Desktop 列表里就是**点开即报错的死条目**；先删索引中途失败 → 只剩一个不再被引用
  的文件，下次删除重新扫到，**可自愈**。两种中途失败的代价不对称，顺序不是随手定的。
  删除走确认框、文案明说不可逆（这是本应用唯一会主动删用户对话记录的地方）。
  <br>**4 条测试**，含一条**接线判据**（三个命令必须在 `generate_handler!` 里 —— 策略门
  `invoke-command-must-exist` 只查正向，写了命令没注册只在用户点按钮时才炸）。
  <br>🔴 **顺手修出一条既有缺陷：i18n 词条值里的 Markdown 会把星号原样显示给用户。**
  应用侧的词条是**纯文本渲染**（全仓无 markdown 渲染器、`dangerouslySetInnerHTML` 0 处），
  所以 `**此操作不可逆**` 在界面上就是带星号的。我自己先踩到（删除确认框），一查 `i18n.ts`
  里还有 **10 处**存量（余额提示、兜底模型/档位 hint、健康探测说明等），一直这么显示着。
  已全部改成「」（中文）/ 去掉星号（英文），并在 `i18n.test.ts` 补了一条判据 ——
  官网侧那条同名策略门（`no-markdown-in-i18n-values`）**只扫 `site/`**，应用侧这条缝此前没人管。
  <br>**零棘轮抬高**：`lib.rs` 三个命令写一行 + 把 `usage_commands` 两行并一行抵掉；
  `i18n.ts` 新分片的 import 与 `i18n.brain` 那行挤一行（同 `codex.rs` 里 `#[path]` 的做法）。
  新文件 `codex_session_ops.rs` 生产段 **266/900**。
  <br>**当前基线**：`cargo test --lib` **1153 passed / 0 failed / 7 ignored**（连跑 2 次）、
  `npm test` **185 passed / 26 文件**、clippy 干净、`tsc --noEmit` 干净、`npm run gates` 全绿。
  浏览器预览已验证：菜单项、标红那一列、警告横幅、勾选 → 删除确认框（文案无星号）、导出按钮。
  <br>📌 **仍未真机验证**：真实 `$CODEX_HOME` 下的列表是否完整（本机只有 4 条会话）、
  删除后重启 Codex 列表里是否没有死条目、导出的 Markdown 在真实长会话上的可读性。

  <br>🔴 **发版前的代码审查又修出 3 条（2026-09-04，v0.1.57）**：
  <br>**① 导出走 blob 下载 —— 真机行为未验证。** 第一版让后端返回 Markdown 文本、前端用
  `<a download>` + `URL.createObjectURL` 存盘。那依赖 WebView2 的下载行为，而**失败形态是
  「点了什么都不发生」**；我在浏览器预览里测得通，但那证明不了 Tauri 里可以。已改为**后端
  直接写进 `<data_dir>/exports/` 并返回完整路径**，前端只负责显示路径 —— 真机必然可靠、
  受 `SYNAROUTE_DATA_DIR` 隔离、路径可回显。也不用 dialog 插件（要新增命令与权限配置）。
  <br>**② `DELETE FROM threads` 没查表在不在。** `session_db_paths` 只按扩展名筛文件，
  `~/.codex/sqlite/` 下将来可能有别的库 → DELETE 报 `no such table` → 一次**成功的删除**
  附带一句无意义的错误消息，用户以为没删干净。已加 `sqlite_master` 检查（同
  `set_threads_provider` 里那道），并补一条回归测试。
  <br>**③ 手写 `.replace("{n}", …)` 而不用 `t()` 的插值能力**（5 处）。`translate` 本来就支持
  `t(key, { n })`，自己再实现一遍是第二份事实来源 —— 两处实现必然漂移。已全部改掉。
  <br>**当前基线**：`cargo test --lib` **1154 passed / 0 failed / 7 ignored**、
  `npm test` **185 passed / 26 文件**、clippy 干净、`tsc --noEmit` 干净、`npm run gates` 全绿、
  零棘轮抬高。浏览器预览复验：插值不再露 `{n}`、导出提示显示落盘路径。

  <br>🔴 **全链路审查又修出 4 条（2026-09-04，v0.1.58）**，头两条都是「新功能没接进既有的
  可观测性」，而那类缺口不会让任何测试变红：
  <br>**① 工具配置预览一个字都没提历史对话。** 那个面板是用户核对「SynaRoute 动了我哪些
  东西」的**唯一**界面，而它只说 `config.toml` / 模型目录 / `auth.json` —— 我们却在改
  `sessions/**` 与 `archived_sessions/**` 的 rollout 首行、`threads` 表、还写清单与 sqlite
  备份。本仓在同一个地方栽过一次（模型目录上线时漏了）。已如实改写，并加一条**按文件类别
  逐项断言**的判据（改文案时强制过一遍清单），同时明说「不改任何对话正文」。
  <br>整段摘要搬进 `codex_session_ops::preview_summary()` —— `codex.rs` 生产段顶在 900，
  而这么一搬它反而降到 **896**（原来 6 行字符串变成 1 行调用）。
  <br>**② 诊断报告里没有会话 provider 一致性。** 用户报「旧对话每次都 401、新建正常」时，
  拿到报告的人看不出有多少会话指向别处 —— 那正是答案。已加一行「Codex 会话: N 条，
  当前 provider=X，指向别处=M」，只在真有会话时打（同 `mcp-stdio.log` 那条的取舍）。
  <br>**③ `session_index.jsonl` 重写时归一了行尾。** 我对 rollout 严格保留行尾、对这个文件
  却用 `lines()` + `join("\n")` —— **同一个功能里两套纪律**。本机实测它是 LF，但那是观察不是
  保证，而归一的收益为零。已改成按原文件保留。
  <br>**④ 「点『启动』重新接入」在代理运行中时是无效指路**（那时按钮显示「停止」）。
  改成条件句：「重新接入一次即可（代理正在运行时，先『停止』再『启动』）」。
  <br>**当前基线**：`cargo test --lib` **1156 passed / 0 failed / 7 ignored**、
  `npm test` **185 passed / 26 文件**、clippy 干净、`tsc --noEmit` 干净、`npm run gates` 全绿零抬高。
  <br>⚠️ **v0.1.57 那个 tag 是个死 tag**：它指向的提交因 `bg-surface-2` 构建失败，
  Release CI 红、**没有 Release 对象也没有任何资产**（API 查过）。没有删它 —— 那要动远端 tag。
  发布从 **v0.1.58** 起算。

  <br>🔴 **会话管理按 CodexPlusPlus 源码补齐（2026-09-05，用户反馈「你的会话管理太简单了」）**。
  取证方式是**读它的源码**，不是读 README —— 文件级索引已进会话记忆
  `gateway-competitor-source-map`（`crates/codex-plus-data/src/provider_sync.rs` 151 KB /
  `codex-plus-core/src/codex_sqlite.rs` / `session_share.rs` + 那份设计文档），
  别再重新摸一遍（clone 与 raw 在本机被封，走 contents API）。
  <br>**读源码当场查出两条我们自己的真缺陷**，都不是「少个功能」而是会出错：
  <br>🔴 **① fork 子会话的 thread id 取错了 —— 删一个分支会把父会话从 Codex 列表里删掉。**
  本机 5 个 rollout 里有 2 个是 fork 形态（文件名带**两个** UUID），而它们首行的
  `payload.id` 记的是**父**会话的 id。我们原先就取那个字段，于是删一个分支会执行
  `DELETE FROM threads WHERE id = <父id>` 并摘掉父会话的 `session_index.jsonl` 行 ——
  用户只想删掉一个派生分支，他真正的那条对话从列表里消失了。已改为从**文件名末 36 字符**
  推导（同它的 `rollout_thread_id_from_filename`），推导不出就留空、sqlite 与索引那两步一律
  跳过（宁可少做，不能做错）。这也解释了为什么 `threads` 表只有 3 行而磁盘上有 5 个 rollout。
  <br>🔴 **② 一次接入会把用户所有历史会话文件的 mtime 全部推到现在。** 我们只改首行那一个
  字段，正文一个字节不动，却没保全 mtime —— 备份工具、文件管理器的「最近修改」排序、任何按
  mtime 增量同步的东西都会认为几百个文件刚被改过。它的设计文档把这条列为必须
  （"Continue to preserve file modification time after rewriting"）。已在改写后原样恢复。
  <br>⚠️ **保全 mtime 让「有没有写过」那条判据当场失效**：原来那条用例正是用 mtime 判
  「已经是目标 provider 就一个字节都不写」的，而现在两者在 mtime 上长得一样。替代判据是
  **首行字节** —— `serde_json` 默认用 `BTreeMap`，重新序列化会把键按字母排序，所以哪怕语义
  相同，一次真实改写也必然改变字节形态（比 mtime 更难绕过）。**加一个保全就要回头看
  「谁在拿这个可观测量当判据」**，否则判据会静默退化成什么都没查。
  <br>**借来的功能（都在会话页上）**：标题列（会话库 `name` → `title`/`first_user_message`
  → 正文第一条用户消息；实测 `name` 是 Codex 自己生成的短标题「实现 Java 快速排序」，
  而 `title` 是原始消息「使用java写一个快速排序」，**它显示后者、我们优先前者**）、
  模型/档位/token 列、统计卡（总数/未归档/已归档/指向别处）+ 会话库路径、
  **同步目标下拉**（候选来自 config 根 provider + `[model_providers.*]` + rollout 里出现过的
  + 会话库里出现过的，当前生效的排第一，带来源徽标）、**「立刻同步」按钮**、
  「接入时自动同步」开关、`session_index.jsonl` 孤儿清理（先备份再删）、删除前备份 rollout。
  <br>🔴 **列表刻意不照抄它的数据源。** 它整个列表**直接读 `state_5.sqlite`**，于是本机 5 个
  会话只列出 3 条 —— fork 子会话在 `threads` 里压根没有记录，而它们**同样带 provider**、
  同样会被 `thread/resume` 用到。我们的口径是「**文件为准 + 库来补充**」：provider 与条目
  来自 rollout（事实来源），标题/模型/token 从库里补，取不到就回落读正文。
  另一个理由是 Codex 在跑时 sqlite 常被 WAL 锁着，而「Codex 正开着」恰恰是用户来这一页的
  典型时刻 —— 以库为准的列表那时会变成空的。`stats.inDb` 与 `total` 的差额就是这个数字。
  <br>🔴 **`CODEX_SQLITE_HOME` 是真的**（二进制里 "`CODEX_SQLITE_HOME` is overridden by an
  exact requirement for sqlite_home"，出自 `core/src/config/requirements.rs`）。不认它的失效
  是静默的：我们对着 `$CODEX_HOME` 下那个陈旧的库写，而 Codex 读的是别处那个 → 用户看到
  「列表里的 provider 怎么改都不变」而 rollout 那半明明成功了。判据做成**纯函数**
  （env 值当入参）+ 一条源码级接线 —— 直接在测试里 `set_var` 会污染同进程并行跑的其它用例。
  <br>🔴 **「被占用」与「不可写」现在能分开了**：Windows 把两者都映射成 `PermissionDenied`，
  而 **raw OS error 32/33**（`ERROR_SHARING_VIOLATION` / `ERROR_LOCK_VIOLATION`）能精确区分。
  于是那句提示从「覆盖两种成因的条件句」升级成精确指路，只在归类不出来时才退回条件句 ——
  在只读卷上说「退出 Codex 再试」是无效指路，用户照做后一字不变。
  <br>**`encrypted_content` 顺手数了**（零额外 IO：改写时本来就要把整份文件流过一遍，
  在 `io::copy` 的读侧挂一个找标记的适配器）。文案**只说「可能」** —— 会不会真的解不开取决于
  上游账号，那是我们看不到的。它也是 CodexPlusPlus 的做法（它的文案里点了
  `invalid_encrypted_content` 这个错误码，但那是**它的**说法、不是我们的取证，故不写进文案）。
  ⚠️ 扫描必须**保留上一块尾部** `PAT.len()-1` 字节：标记恰好跨在两次 `read` 边界上会静默漏掉，
  而漏掉的表现是报告说「没有加密内容」—— 正是用户要据此判断「这条旧对话还能不能续」的那一位。
  <br>**删除改成先备份**（`backups/codex-sessions-deleted/`，保留 30 天），**备份不成就不删
  那一条**，成功消息回显备份目录。它的界面上写着「删除会创建本地备份」，那是对的 ——
  而我们原先的确认框写「不可逆、SynaRoute 不会为它们留备份」。
  🔴 **保留口径必须是「按天数过期」而不是「留最近 N 份」**：删除的每条是**不同的文件**，
  按数量裁到 5 份会让用户勾的另外 15 条备份当场消失，而确认框刚承诺了备份 ——
  正是本仓最忌的「界面说做了、实际没做」。
  <br>**偏好落在自己的小文件里**（`codex-session-prefs.json`）：`AppSettings` 会被前端整份
  `saveSettings` 覆盖（`userPrefsParity` 那条判据就是为此建的），而 `model.rs` /
  `SettingsPage.tsx` 棘轮余量都是 0。🔴 **绝不能塞进回滚清单
  `codex-session-providers.json`** —— 那份文件在还原成功后会被**删掉**，偏好会跟着消失，
  而它是我们唯一的原值凭据，多一个用途就多一条搞坏它的路（有判据钉着）。
  <br>**互斥用进程内 `Mutex`，不做它那样的锁文件**：它必须跨进程（launcher 与 manager 是两个
  可执行文件），而我们只有一个进程 —— 锁文件带来的是「上次崩溃留下陈旧锁、此后永远同步
  不了」，而它要防的东西在这里压根不存在。有了手动按钮之后接入那趟与用户点按钮那趟确实可能
  同时跑，而清单的「首记即锁」依赖读-改-写是原子的。
  <br>**当时记录的「刻意不做」四项**（其中第②条已被 09-06 推翻，别按旧文字行动）：① **它的会话分享**（自建 share.codexpp.cc + E2E 加密）
  —— 那是把用户的对话上传到第三方服务，与本仓「不把项目代码/用户数据发给第三方端点」直接冲突；
  ② ~~**`local_thread_catalog` 缺行修复**（往 Codex 库里 INSERT 行让消失的会话重新出现）—— schema 逆向的面太大，而我们的 sqlite 一直是 best-effort/只 UPDATE~~ **已实现受限的补缺行（`INSERT OR IGNORE`），只在列、host_id、source_kind 都可验证时执行**；
  ③ **`.codex-global-state.json` 的 workspace roots**（Desktop 项目侧栏的可见性，与 provider/401 正交，5 个键的面）；④ **`threads.model` 的 `[1M]` 后缀清理** —— 那是它自己给模型名加后缀带来的问题，我们不写后缀。
  <br>**判据：后端 17 条注入 + 前端 3 条注入全部按预期变红。** 后端那 17 条里有 4 条第一次
  报「仍绿（0 passed）」—— 过滤器写成了**文件名**而模块名是 `#[path]` 挂载后的 `files`/`view`/
  `sync`，`cargo test --lib codex_session_fs` 匹配到 0 个测试。**脚本自带的「0 个用例就主动
  判失败」那道防线抓住了它**（同 `catalog_is_accepted_by_the_real_codex` 那次 `--exact` 的坑）。
  另有一条注入**编译不过**（`stats.mismatched = rows.len()` 触发 E0502，借用检查器不让）——
  按 CLAUDE.md 那条「注入不变红的第四种成因」换成 `+= 1` 才验到，同时把夹具从 1 行改成
  **2 行只有 1 条不一致**（1 行时 `1 == 1`，错误实现照样绿）。
  <br>新增两条判据补接线盲区：`tests/codexSessionPage.test.ts`（前端必须直接用后端算好的
  `stats.mismatched`、不许自己再 filter 一遍 —— 两处各算一遍的表现是「表头说 3 条、表里标红
  1 行」；删除确认文案里的备份目录名从 Rust 的 `BACKUP_KIND` 抽出来对账 —— 后端改了目录名
  而文案没跟上，用户会去一个不存在的目录里找他的对话），以及五个新命令必须在页面上真有调用点。
  <br>⚠️ **策略门跟着「文件会被拆开」这件事一起改了**：`no-hardcoded-local-paths` 的跳过清单
  原先写死 `src/lib/mockData.ts` 一个文件名，于是把演示数据拆成 `mockData.sessions.ts` 之后，
  同一批演示用假路径又被报成违规。已改成按 `src/lib/mockData.` 前缀跳过 —— 而拆分片是本仓
  为了让 mockData 不超行数上限的**常规**动作，判据必须预期它。同 i18n 分片那条教训。
  <br>**零棘轮抬高**：新增 4 个 Rust 模块（`codex_session_fs`/`view`/`sync` + 既有 `ops`）与
  2 个前端文件（`SessionTable.tsx` / `mockData.sessions.ts`）；`codex_sessions.rs` 把文件层原语
  搬进 `files` 后从 900 降到 **838**，`lib.rs` 靠合并两行命令注册腾出 1 行放 5 个新命令。
  <br>**当前基线**：`cargo test --lib` **1179 passed / 0 failed / 7 ignored**、
  `npm test` **188 passed / 27 文件**、clippy 干净、`tsc --noEmit` 干净、
  `npm run gates` 全绿零抬高、`npm run build` 的 tailwind 令牌门绿。
  <br>📌 **仍未真机验证**：真实 `$CODEX_HOME` 上的标题列（本机只有 5 条会话，且其中一条标题是
  几千字符的审查提示词）、「立刻同步」在 Codex 开着时是否如实报「N 条被占用」并给出精确指路、
  删除后重启 Codex 列表里是否没有死条目、索引孤儿清理在真实索引上的效果、
  以及 mtime 保全（同步一次后文件管理器里的修改时间应当不变）。

  <br>🔴 **同一轮里在它之上做的四项（不是照抄，是它没有的）**：
  <br>**① 「这条对话用的模型现在还服务得了吗」—— 只有代理侧能回答的那一位。**
  启动器类工具（CodexPlusPlus / codex-provider-sync）永远给不出它，因为它们没有 Key 池。
  用处很具体：用户点开旧对话报错，而 provider 那一列是**绿的** —— 真成因是他后来删掉了服务
  `glm-5.3` 的那条 Key、或改了模型映射。判据是 `model_pool::may_serve` 对 Codex 分类当前启用
  的 Key 池取「有没有任何一条可能服务它」。
  🔴 **压根没有启用的 Key 时一条都不许标**：那只说明用户还没配 Codex，而按「没人能服务」判
  会把整张表刷红 —— 同 `balance_gate` 的「查不到 ≠ 为零」。三个边界（认识/不认识/没有 Key）
  一起钉在一条用例里，注入即红。
  <br>**② 筛选：文本框 + 「只看指向别处」+ 「只看模型已失效」。** 它的界面没有筛选，而几百条
  会话时列表本身就不可用。纯前端（整份列表已在手里，为一次筛选再跑一趟 IPC + 重扫几百个文件
  毫无道理）。⚠️ **它不是把 `stats.mismatched` 重算一遍** —— 那一位仍然只来自后端，
  这里算的是「当前筛选下显示几行」，统计卡永远报全量，两个数字回答不同问题。
  <br>顺手堵了自己造出来的一个坑：**勾完再筛选会让选中项藏起来，而藏着的条目照样会被删。**
  已在选中条上单独报「其中 N 条已被当前筛选隐藏，但仍会被删除」。
  <br>**③ 「立刻同步」加确认框。** 它是点一下就写。而我们这一版的同步目标是个**可以任选的
  下拉**（能指向任何 provider id），误操作代价比只有「同步到 synaroute」那一版高得多；
  本仓刚在大脑聚合那轮定下同一条纪律（让用户确认的必须是他看到的那份，为此把落盘拆成
  Phase2a 预览 + Phase2b 写入）。确认框里的条数用**用户正在看的这份列表**算，刻意不取
  `stats.mismatched` —— 那一位是与 `config.toml` 当前生效的 provider 比，而这里比的是下拉里
  选的目标，两者未必是同一个 provider；真正权威的数字是同步完那条结果消息。
  有一条跨语言判据钉住「按钮只打开确认框、`api.syncCodexSessions` 只有一个调用点」。
  <br>**④ 标题回落加进程内缓存**（键 = 相对路径 + mtime 毫秒 + 字节数）。这是**我们独有的
  性能问题**：它整个列表读 sqlite、天然不碰文件，而我们「文件为准 + 库来补充」，库里没有记录
  的会话要开文件读第一条用户消息 —— 而列表页是可以反复刷新的（点刷新、同步完自动刷、切页面
  回来再刷），几百条会话时每次刷新就是几百次 open+read。
  🔴 **键里必须带 mtime**，缺这一半的表现是「用户继续对话之后标题永远停在旧的那条」，
  而那种陈旧是静默的。判据两个方向都钉：等长换掉正文并把 mtime 拨回去 → 必须命中缓存；
  mtime 往后拨 → 必须失效。
  ⚠️ 缓存**上限**那一条没有机械判据（要造 4096 个夹具文件），代码里写明了守不住 ——
  别把那句注释读成「有测试在守」。
  <br>**判据总账**：后端 17 + 2 条、前端 3 + 2 条注入全部按预期变红，另有 1 条如实记为
  「没有判据守着」。当前基线 `cargo test --lib` **1181 passed / 0 failed / 7 ignored**、
  `npm test` **189 passed / 27 文件**、clippy 干净、`tsc` 干净、`npm run gates` 全绿零抬高、
  `npm run build` 的 tailwind 令牌门绿。
  <br>⚠️ **clippy 拦了一次 `type_complexity`**（`Mutex<Option<HashMap<(String,u64,u64),String>>>`）
  —— 抽成 `type TitleCache` 即过。那个 lint 是对的：三层嵌套的键类型放在 static 上没人读得懂。

- **第三批（三项借鉴）+ CodexPlusPlus 剩余两项已全部做完（2026-09-06）**。23 条注入全部按预期
  变红，2 条如实记为「没有判据守着」。逐项记结论，**其中两项的判据刻意与它不同，别照它「补齐」回去**：
  - 🔴 **客户端环境变量冲突检测**（[`env_conflicts.rs`](src-tauri/src/tools/env_conflicts.rs)）。
    失效形态是「接入提示说成功、请求一个都没到代理」，而界面上的一切（config 文件、代理状态）
    都是对的 —— 用户完全看不出原因。三处判据与 CodexPlusPlus 的 `env_conflicts.rs` **不同**：
    <br>① **它只查 `OPENAI_*`，我们主要查 `ANTHROPIC_*`，且刻意把 `OPENAI_*` 降成 `notice`。**
    取证（codex.exe 0.151.0-alpha.7.2）：`OPENAI_BASE_URL` 全二进制**只出现 1 次**，紧邻的源
    文件路径是 `network-proxy\src\credential_broker\providers\openai.rs`（凭据代理组件，不是
    provider 解析路径）；`OPENAI_API_KEY` 那 23 处旁边是 `env_key` /
    `experimental_bearer_token` / `requires_openai_auth` 三个字面量 —— 也就是说环境变量是经
    `env_key` 起作用的，而**我们写的 provider 块刻意不写 `env_key`**（`codex.rs:945` 有测试
    钉着）。照它那样报成 conflict，对**每个装过 OpenAI SDK 的用户**都是假警。
    <br>② **判据是「指向别处」而不是「存在」。** 它的 `EnvConflict` 只带一位 `value_present`，
    而 `ANTHROPIC_BASE_URL` 恰好等于我们的入口是完全正常的形态 —— 报它等于叫用户去删一个
    **正确**的设置。
    <br>③ 🔴 **目录变量两侧不一致 —— 它刻意排除了 `CODEX_HOME`，而那是最静默的一种。**
    三种形态都要报：注册表有、进程没有（用户在系统设置里配过，我们没继承到 → 我们写默认
    `~/.codex`、Codex 读他配的那个）；进程有、注册表没有（**用户双击启动 Codex 时**读默认目录）；
    两侧都有但值不同。三种下表现一样：接入说成功、Codex 里毫无变化，而两边各自都「正确」。
    <br>**凭据类的值绝不外发**：名字含 `TOKEN`/`KEY`/`SECRET`/`PASSWORD` 的只报「已设置」——
    这些发现进诊断报告（用户会发给别人）与界面，同 `lan_guard` 那条。URL 与目录**要**带值，
    那正是「指向哪里」这个答案本身。
    <br>🔴 **移除必须广播 `WM_SETTINGCHANGE`，少了这一步按钮就是空动作**：Explorer 缓存着
    一份环境块，用户从开始菜单启动 Codex 时继承那份缓存 → 删完、重启客户端、问题照旧，
    而用户会得出「SynaRoute 说删了但没删」（比不提供这个按钮更糟）。为此给 `windows` crate
    加了 `Win32_UI_WindowsAndMessaging` feature。读注册表用 `winreg = "0.55"`——**零新增 crate**
    （`auto-launch` 已经把同一个版本拉进依赖树），刻意不用 `Win32_System_Registry`：
    那要 40 行 unsafe 做 `RegEnumValueW` 的宽字符缓冲区管理，而这里只是读一串字符串。
    <br>**只 banner `conflict`，不 banner `notice`**（`EnvConflictBanner.tsx`）；移除走确认框 +
    先备份 JSON，**备份失败一律不动手**（那是用户的系统环境）；**只删我们报出来的名字**——
    否则这个 IPC 命令就是一个任意注册表删除原语。
    <br>⚠️ **备份那两步只有第一步有夹具**：备份文件名带时间戳，没法预先把它做成目录去让
    `write` 失败，而只读属性在 Windows 上拦不住目录内建文件。注入实测确认「把
    `fs::write(..)?` 改成 `let _ =` 时那条仍绿」，故第二步由一条**形态判据**钉住
    （`the_backup_write_must_propagate_its_error`）—— 别把那条夹具读成「两步都验过了」。
  - 🔴 **`config.toml` 外部改动监听**（[`codex_watch.rs`](src-tauri/src/tools/codex_watch.rs)）。
    `drift_state` 一直是**被动**的（只在启动/接入/打开预览时查），而改写 config.toml 的另外
    三方都不通知我们：Codex 桌面端自己会重写它、cc-switch 切档、用户手改 —— 于是「接入已失效」
    要等到下次打开应用才被发现，而那段窗口里每个请求都是 401。
    <br>**不引入 `notify` crate**（判据同 `socket2` 那条的取舍标准）。顺带一条实质理由：
    文件系统事件在这个场景**反而更差** —— 编辑器与 Codex 写盘常是「写临时文件 + rename」，
    会产生一串事件（有时带一个「文件短暂不存在」的中间态），要自己去抖；轮询 mtime 天然只看终态。
    <br>🔴 **必须独立起线程**（`balance_gate` 上踩过完整一遍：搭 `check_all_categories` 的车
    会让 `health_check_interval_secs == 0` 这个**无关设置**静默停掉本功能）。判据两个方向都钉：
    `lib.rs` 必须有那一行、`health.rs` 不许出现本模块的调用、本模块自己不许读那个设置。
    <br>**只在「变了 且 有告警」时落事件**，可折叠 + 固定折叠键 —— mtime 变化本身不是问题
    （Codex 每次会话都可能回写 `model`），无条件落会把有用事件挤出 `MAX_EVENTS` 环（同 B4 那次）。
    <br>**第一轮只记基线不报告**：启动自检那条路已经查过一次，再报一次就是同一件事说两遍。
    <br>判据里刻意写明**已知漏检**：「内容变了但 mtime 与大小都没变」不认（需要等长替换 + 回拨
    时间戳，不是真实场景 —— 而 `codex_session_view` 的标题缓存刻意利用了同一个性质）。
  - 🔴 **Responses 侧 `encrypted_content`：只做了取证 + 取证钩子，刻意没做整流。**
    2026-09-06 专查一轮，结论是**我们手上仍然没有真实错误文案**：
    `invalid_encrypted_content`（第三方 README 提到的码）在 codex.exe 里 **0 命中** ——
    它若存在也是**上游 API** 的码；`failed to decrypt` 那两处与推理无关（一处是 agent identity
    的 encrypted task id，一处是它自己的 secrets 文件）。但**机制是确凿的**：
    `reasoning.encrypted_content` 以 Responses API 的 `include[]` 取值出现，旁边还有官方指引
    原文「with `store: false` or ZDR, request and replay `reasoning.encrypted_content`」——
    Codex 确实会请求并回放它，而我们同协议直通会把它原样转给**另一个账号**。
    <br>故本轮**不做字段摘除**（`thinking_rectify` 那条路「修一个 400 换来另一个 400」踩过
    三次，摘字段的边界必须先有真实响应），改为在 `error_hint` 加一支**取证钩子**：命中就给
    一段说明 + **明确请用户把上游原文报上来**。文案里写死「SynaRoute 对这个字段不做任何改写」
    并有判据钉住「不许声称已自动摘除」—— 说做过就是界面撒谎，而用户会据此排除掉真相所在的方向。
    <br>⚠️ 判据第一版写成「加密那支里不许出现『扩展思考签名』」，被自己的文案打回：
    那段说明**就该**点出「与那一族同源」。改成钉**可行动的那一位**（思考块会自动摘除后重试、
    加密内容什么都不做）。
  - 🔴 **`local_thread_catalog`：第三份 provider 副本，我们此前一份都没写**
    （[`codex_session_catalog.rs`](src-tauri/src/tools/codex_session_catalog.rs)）。
    本机实测：provider 在磁盘上有**三份**（rollout 首行 / `threads.model_provider` /
    `local_thread_catalog.model_provider`），而 `local_thread_catalog` **不在**
    `state_5.sqlite` 里、在**新布局**的 `sqlite/codex-dev.db` 里，**而那个库没有 `threads` 表**。
    也就是说两张表在两个不同的库里 —— 只按「有 `threads` 表的库」去写，这一份永远不会被碰到。
    好消息是它**不影响路由**（`thread/resume` 只读 rollout），所以此前的 401 修复是完整的。
    <br>做了三件事，风险递增，**每件都只在列已存在时做**：同步 `model_provider`（UPDATE）、
    清 `missing_candidate`（UPDATE，我们手上恰好有「rollout 真的在磁盘上」这个事实）、
    补缺行（`INSERT OR IGNORE`）。
    <br>🔴 **补缺行的四条收窄**：列不齐就整个跳过；`host_id` 从
    `local_thread_catalog_hosts` 取真实值、**取不到就不做**（不硬编码 `"local"`——那是猜，
    猜错会插出一条 Codex 认不出的行）；`source_kind` 取不到那一行也不补（NOT NULL 列被塞一个
    Codex 认不出的来源比少一行糟）；**刻意不写 `local_thread_catalog_sync_state` 的水位线、
    也不删任何行**（它的「全量同步」会做这两件事，而推进水位线可能让 Codex 跳过它本该自己做的
    扫描；删条目属于「影响范围超出修复」）。`observation_sequence` 接着现有最大值逐条递增、
    `catalog_revision` 按补行数推进 —— 那两个是 Codex 自己的账，序号重复会让它把两条记录看成
    同一次观察，不推 revision 则补了行而 Desktop 可能不刷新。
    <br>🔴 **「修它就能让会话回到列表」这句话我们没有取证**：`has_user_event` 在 codex.exe 里
    只出现在 DDL 与 migration 文本里，没有证据表明它门控列表可见性。故文案只说**做了什么**
    （「补了 N 条索引记录、清了 N 个失效标记」），不承诺「会话会回来」。
    <br>⚠️ **一条注入仍绿是判据重叠不是盲区**：删掉 `supports_repair` 那道门之后 INSERT 会
    引用不存在的列 → SQL 报错 → `inserted` 仍是 0，于是只看它的断言照样绿。已把判据改成
    「**干净地**跳过」（要求 `skipped` 为空），那道门的贡献才变成机械可观测的。
  - **`.codex-global-state.json` 的项目归属：只读，绝不写。** 会话页现在显示每条对话属于哪个
    项目、以及「未归入项目」——**那正是「这条对话为什么不在我的项目侧栏里」的答案**，而它与
    provider 正交，看 provider 那一列永远看不出来。
    <br>🔴 **不写的理由是具体的**：它是 Electron 的持久化 atom store，本机实测 **24 个顶层键**，
    装着窗口位置、onboarding 标记、以及 `prompt-history`（用户逐字打过的每一句话）。
    Desktop 运行时整份持在内存里并按自己的节奏整份写回 —— 我们去写它就是「最后写的人赢」，
    **可能把 Desktop 更新的状态整片抹掉**（用户会看到 prompt 历史莫名消失）。CodexPlusPlus
    写它，我们刻意不写；有一条形态判据钉住「本模块生产段不许出现 `fs::write` / `File::create`
    / `write_all`」。
  - **它的「会话分享」我们不做**（自建 share.codexpp.cc + E2E 加密上传）：那是把用户的对话
    上传到第三方服务，与本仓「不把项目代码/用户数据发给第三方端点」直接冲突。同一需求的本地
    等价物**已经有了** —— 导出 Markdown（后端直接落盘到 `<data_dir>/exports/`，且刻意只带
    对话正文，不带 developer 消息 / 工具输出 / `encrypted_content`）。
    <br>**刻意不做导入**（把别人的 rollout 写进 `$CODEX_HOME`）：那要凭空造 sqlite 与 catalog
    记录，正是上面那条「补缺行」里风险最高的部分，而没有人要求过这个方向。
  <br>**当前基线**：`cargo test --lib` **1208 passed / 0 failed / 7 ignored**、
  `npm test` **189 passed / 27 文件**、clippy 干净、`tsc --noEmit` 干净、
  `npm run gates` 全绿（棘轮**下调 2 项**：`lib.rs` 1870→1868）、`npm run build` 的
  tailwind 令牌门绿。三个新模块生产段：`env_conflicts` 481/900、`codex_session_catalog` 375/900、
  `codex_watch` 104/900。
  <br>⚠️ **本轮踩到的三件事**：① `text-warning-foreground` 这个令牌**不存在**，写了一条 CSS
  都不生成 —— 被 `npm run build` 里的 tailwind 令牌门当场抓住（`npm run gates` 抓不到它，
  那道门在 build 里）；② 又一次栽在 `node -e` 的反引号上（模板串被 bash 当成命令替换），
  改成写临时脚本文件；③ `CategoryPage.tsx` 是 **CRLF**，LF 锚点静默命中 0 处 ——
  按目标文件实测行尾，别按记忆。
  <br>📌 **仍未真机验证**：真实注册表里有 `ANTHROPIC_*` 时 banner 是否出现、点「移除」后
  重启客户端是否真的生效（`WM_SETTINGCHANGE` 那一步只能真机验）、外部改 config.toml 后 60s
  内是否落告警事件、`local_thread_catalog` 补行后 Desktop 列表里那些会话会不会回来
  （**这一条我们本来就没承诺**）、以及项目归属那一列在多项目机器上的表现。

- 🔴 **全链路审查（2026-09-06，第三批之后）：修出 3 条真缺陷 + 推翻自己两条错结论。**
  <br>本轮最值得记的**不是**那些缺陷，而是**两条「我说做不到、其实是我自己挡的」** ——
  它们同形，而且都被我写进了本文档当结论用。用户连问两次「这个也可以跑通吧」才逼出来。
  - 🔴 **① `StreamExt::buffered` 那句「走不通，别再试」是错的（已改写，别再引用）。**
    观测是真的：`buffered(N)` 把借用 `calls` 的 future 塞进 `FuturesOrdered`，那个具体类型
    参与 auto-trait 推导，实测让 **`mcp.rs` 里两处与本改动无关的 `tokio::spawn`** 编译失败
    （`Send` is not general enough）。**错的是从它推出的结论** —— 那是 higher-ranked lifetime
    推导的已知局限，不是「滑动窗口做不到」。
    <br>**`Semaphore` + `join_all` 拿到完全一样的语义，且压根不引入 `FuturesOrdered`**，
    推导问题从源头不存在。一次编译通过，那两处 spawn 毫发无损。现在是真滑动窗口
    （谁做完谁让位），批屏障那个「一批里最慢的拖住下一批」的代价没有了；顺序仍由 `join_all`
    保证（**按入参顺序返回，与完成顺序无关**）—— tool_result 与 tool_use 按位置配对，乱序即 400。
    <br>**教训**：「实测某个写法编译不过」是观测；「这条路走不通」是**结论**。把前者升级成后者、
    再写上「别再试」，等于给下一个人立一道不存在的墙。同「带『已核对』字样的注释是更贵的一种
    过时」那条 —— 只是这次更贵，因为它劝阻的是**尝试**。
  - 🔴 **② 「并发限流做不到」的障碍是一条我自己写的判据。**
    原话是「唯一合适的挂点 `guard_stream_idle(resp.bytes_stream())` 有源码级判据钉着
    『恰好 2 次』，改签名会让那条判据失效」。**判据是我们自己写的，改它就行。**
    已改成按「函数名出现两次 + 两处字节流都交出去」判，加参数不再触发。
    <br>顺着同一个形状还发现 `tool_calls_must_run_concurrently` 也钉死了
    `.chunks(MAX_CONCURRENT_TOOLS)` —— 于是把实现换成**更好的**信号量时它当场变红，
    而那次改动没有破坏它想守的任何一条。已改成两种手法都接受，并额外钉住
    「建了信号量必须真的 `acquire`」（只 new 不 acquire = 上限是摆设，注入验证过）。
    <br>🔴 **判据要钉「性质 / 来源」，不要钉「某一种写法」** —— 钉手法的判据会在有人改进实现时
    制造**假红**，而假红的代价是**改进被撤回去**。本仓已经为此付过一次代价（就是①）。
    <br>📌 **限流本身仍未实现**（障碍清掉了 ≠ 做完了）：还缺一个「限额从哪来」——
    `KeyParams` 没有这个字段，加它会连带 UI 与 `providerKeyDraftParity`。属独立一轮。
  - 🔴 **③ `quota_window` 在聚合路径的接线补上了 —— 原先记的「刻意未做」理由是反的。**
    旧理由写「窗口对它自己无用」，而 `gate.rs:85` **一直在读**这个窗口。缺的是**写**那一半：
    聚合撞 429 时从不武装窗口，而 **429 刻意不计熔断**（那条规则是对的）→ 熔断层也兜不住
    → 一条撞了配额的 Key **每一轮聚合都白打一次**，每轮重复且完全静默。
    <br>实现：`AppError::Upstream` 加**独立**的 `retry_after` 字段（不从 `msg` 里 parse ——
    同「状态码必须是独立字段」那条，从人类可读文本反推数字会在文案改动时静默失效）；
    新增 `upstream_http_after` 而**不给 `upstream_http` 加参数**（它有 15 个调用点，
    其中只有少数几处拿得到这个值，加参数会让另外那些被迫写 `None`，而一个到处是 `None` 的
    参数下一个人会照着抄成 `None`）；`parse_retry_after` 从 `proxy.rs` 提成 `pub(crate)` 共用。
    <br>🔴 **必须在读响应体之前读头**：`resp.text()` 消费掉 `resp`，之后再读头恒为 `None`
    —— 那个失效方向是静默的（窗口永不武装，而代码看起来是对的）。两处非 2xx 都改了。
    <br>挂点是 `record_failure`（聚合两条失败路径的**汇总点**），不在两处各写一遍。
    <br>**3 条注入全红**，含一条**反向**判据：「上游没给 `Retry-After` 时不许凭空造窗口」——
    凭空造会把一条只是偶发限流的 Key 挡上 60s，是这个改动唯一可能引入的误伤方向。
  - 🔴 **④ 新代码自己的真缺陷：环境变量 banner 在桌面端页面指错方向。**
    `EnvConflictBanner.relevant` 原先对 `claude-desktop` 也报 `ANTHROPIC_*`，而**桌面端压根
    不读那些变量** —— 它走 `deploymentMode=3p` + `configLibrary/{ID}.json`（`tools.rs` 模块头
    有取证：早期往 `claude_desktop_config.json` 写 `baseUrl` **从未生效**，因为桌面端
    「无 baseUrl 概念」）。在那一页报它 = 叫用户去删一个与他的故障毫无关系的系统设置，
    而真正的成因（部署模式没切、配置档没写进去）被这条告警盖住。已收窄成只对 `claude-cli` 报。
  <br>**另外三条来自上一轮自审、这轮才闭环**（都是「新加的防线自己带出来的洞」）：
  `remove_from_index` 非原子 + 吞错（**击穿了模块头那条刻意的删除顺序** —— 索引没删成却照删
  文件，得到的正是那个顺序想避免的死条目；已改 temp+rename + 返回 `Result` + 调用方早退）；
  `CODEX_HOME` 有一个能点、点了返回「没有可移除的项」的移除按钮（已加 `removable` 作**唯一**
  事实来源，目录变量恒 false —— 正确处置是对齐两侧，删它会破坏用户自己配的 Codex 布局）；
  非 Windows 上把「什么都没做」报成「已移除 N 个」（`remove_user_env_value` 改返 `bool`）。
  <br>⚠️ **`mockData.ts` 撞了新文件上限 906 > 900**，抽出 `mockData.env.ts`。腾空间**是删/搬，
  不是重排** —— 本仓为这条栽过两次。抽的时候顺手修出一个真 bug：`"D:\codex-home"` 里
  `\c` 在 TS 中就是 `c`，演示数据一直渲染成 `D:codex-home`（不存在的路径形态）。
  <br>⚠️ **又一次栽在 `node -e` 的反引号/正则上**（bash 把模板串当命令替换、把 `\\` 吃掉），
  以及 **`types.ts` 是 CRLF** 导致 `^\s{2}` 锚点全部对不齐 —— 这两条 CLAUDE.md 都记过。
  **一次性脚本一律写文件，别走 `-e`；两侧先归一行尾再对账。**
  <br>**本轮机械核过的三件**（都干净）：10 个新 IPC 命令的端到端接线（Rust 定义 → 
  `generate_handler!` → `bridge.ts` → UI 调用点，逐个 4 段齐全）；8 个 serde 结构体与
  `types.ts` 的字段对账（`SessionPrefs` 后端自用、不过 IPC，已在脚本里显式排除而不是当缺失）；
  `i18n.sessions.ts` 两侧 **81 键**与占位符逐条一致。
  <br>⚠️ **收尾时被 clippy 抓到一件比 lint 更重的事**：`upstream_http_after` 与
  `upstream_retry_after` **从未被调用** —— 也就是说③的接线（`completion.rs` 读头 +
  `record_failure` 挂点）压根没落盘，只有 `error.rs` 那一半在。我在此之前已经把③写成
  「已完成」了。抓住它的是 `dead_code`，不是任何测试。
  <br>**教训**：`cargo build` 通过 ≠ 新写的东西被接上了。**加了一个 `pub fn` 而没人调它，
  唯一会说话的是 clippy** —— 收尾必须跑它，而且「基线数字对不上」（当时 1212 而我记了 1217）
  是同一件事的第二个信号，别当成随机波动。
  <br>**当前基线**：`cargo test --lib` **1213 passed / 0 failed / 7 ignored**、
  `npm test` **189 passed / 27 文件**、clippy 干净、`tsc --noEmit` 干净、
  `npm run gates` 全绿（棘轮**又下调 1 项**）、`npm run build` 的 tailwind 令牌门绿。
  <br>⚠️ ③补完之后 `aggregate.rs`（+15）与 `proxy.rs`（+3）都撞了冻结值。**靠压缩既有表述腾回来，
  一行上限没抬** —— 长论证搬进那条测试的文档注释（测试段不计入棘轮），模块头的分点列表并成整句。
  <br>🔴 **继续往下审又修出 3 条，全在 `EnvConflictBanner` 上，且都是「界面撒谎」那一族**
  （新增 [tests/envConflictBanner.test.ts](tests/envConflictBanner.test.ts)，4 条注入全变红）：
  <br>**⑤ 桌面端报 `ANTHROPIC_*` —— 指错方向。** 见上面④，这里补的是判据。
  <br>**⑥ `note` 与 `found` 不随分类清空。** 本组件**不随分类重新挂载**（只是换了个 prop），
  而 `note` 参与渲染判据（`found.length === 0 && !note` 才返回 null）。于是在 claude-cli 上点过
  「移除」之后切到 codex，那条横幅**照旧显示**、写着 claude-cli 那次的结果，而 codex 这边压根
  没有任何问题。第二半是 `found`：新一趟取数返回前旧分类的发现还挂在屏幕上 —— 同本仓
  「切分类时在途 IPC 把上一个分类的 Key 写进新分类页」那条 P0 的形状。
  <br>**⑦ 🔴 我自己写的那道竞态守卫是恒假的。** 第一版写
  `const started = category; … if (started !== category) return;` —— **`category` 是闭包捕获的
  值**，`await` 之后它仍是这一趟开始时的那个，两边永远相等，守卫等于没写。已改为
  `useRef` + `currentRef.current`（ref 才读得到最新值）。
  <br>**教训**：「在 async 回调里比对一个 prop 判断自己是否过期」这个模式，**只有读 ref 才成立**。
  写完这类守卫要问一句「我比的两个值会不会是同一个」—— 恒假的守卫比没有守卫更糟，
  因为它让人以为这一维已经防住了。判据里为此加了一条**反向**断言（不许出现
  `started !== category` 那个形态）。
  <br>⚠️ 那 5 条判据里 `relevant` 是**从源码抽出来执行**的，不是在测试里抄一份 ——
  抄一份的话组件改了判据、测试照样绿（同 `modelMappingRows` 的做法）。
  <br>✅ **并发限流本体已实现（2026-09-07）**，见下一条。本轮改动**未出包**。

- **每 Key 并发上限：弹性第五层（2026-09-07）**。实现在
  [`concurrency.rs`](src-tauri/src/concurrency.rs)（`#[path]` 挂 `health` 下 —— 同族，
  且 `proxy.rs` 余量是 0）。这条是上一轮「障碍清掉了 ≠ 做完了」那句话的兑现。
  <br>**它治的是前四层都治不了的那一种**：熔断 / 模型锁 / 配额窗口 / 余额闸门的共同前提都是
  **先失败一次**。而中转站按并发限流的相当多，撞上去是 429 或 `bad_response_status_code`，
  而 **429 刻意不计熔断**（那条规则是对的）→ 我们只会一次次白撞。配额窗口只兜得住
  「上游明说了多久之后再来」，兜不住「它只是拒绝、不给头」。
  <br>🔴 **槽位必须活到响应体 drop，不是拿到响应头就放。** 这是本模块唯一容易做错的地方，
  也是它当初被判成「做不到」的原因：流式请求在**拿到 2xx 之后**才是真正占用上游那一段
  （SSE 可达几分钟）。在 `send()` 返回时就释放，等于只限制了「同时握手的数量」——
  而真实并发压力全在握手之后，也就是**这个上限会静默地什么都不限**。
  挂法是把 permit 交给 `guard_stream_idle` 一起搬进流的状态机（`unfold` 的 state），
  流被 drop（正常结束 / 客户端断开 / 静默超时注入后终止）时它跟着 drop ——
  不用在三条终止路径上各写一次释放。非流式那条不用特别处理：`resp.bytes()` 在同一作用域
  await 完，permit 随函数返回落地。
  <br>🔴 **permit 刻意不进 `StreamAttempt::Streaming`**（第一版加了那个字段，编译不过）：
  两个 guard 调用点都在 `try_stream_to_key` **内部**，permit 在那里就用完了。
  让它跨函数传是多余的，且会在构造点与消费点之间制造一个「能被就地 drop」的窗口。
  <br>**进程级常量而不是 `KeyParams` 字段**：加字段会连带 KeyEditor 的 UI、
  `providerKeyDraftParity`、`upsert_key` 的运行态清单 —— 而那条链上本仓刚栽过一次
  （`allow_in_aggregate` 保存一次 Key 就被清成 false）。本层的收益不依赖用户填对一个数字。
  日后要做成可配，改成「读 Key 上的值、缺省回落本常量」即可，**调用点一行都不用动**。
  <br>**阈值 8、排队不拒绝**：判据是「不改变今天正常用户的体验，只削掉尖峰」（实测 CC 单会话
  并发 2~4，Codex 工具循环受 `MAX_CONCURRENT_TOOLS` 约束也在这个量级）。宁可这一层偶尔不起
  作用，也不要它成为正常使用下的排队点 —— 后者的表现是「代理变慢了」而用户无从归因。
  满了 `await` 而不返回错误，理由同 `balance_gate` 的「降级不剔除」：这一层的判据是**我们自己
  猜的**（用户上游到底允许多少并发我们不知道），猜错时排队只是慢一点，拒绝则是把一个本来会
  成功的请求变成失败。
  <br>诊断报告 Key 摘要行加了「在途=N/8」：撞满时的表现是**请求变慢**（在我们这边排队），
  而那与「上游慢」在用户侧长得一模一样 —— 没有这一位，排障者会去查上游而真相在代理内部。
  <br>**4 条注入全部有结论**（全变红），含一条源码级接线判据（第 19 次同类盲区：3 条行为用例
  直调本模块函数，把 `proxy.rs` 那两行 `acquire` 删掉它们照样全绿）。
  <br>⚠️ **判据第一版有两个洞，都是注入实测抓出来的**：
  ① 只钉「调了 `acquire`」→ 把实参换成固定串（= 退化成全局上限，一条 Key 的流量挡住所有 Key）
  照样绿。已改成钉 `acquire(&key.id)`。
  ② permit 那一侧只列了 `let _ = permit;` 的**反向黑名单** → 注入用
  `drop(permit); … guard_with(.., None)` 就绕过去了。**正向断言（「它必须交给 guard_with」）
  比一串黑名单可靠** —— 列黑名单永远漏一种写法。
  <br>🔴 **两条关于「注入脚本自己」的教训，都是这一轮踩的**：
  <br>① **被外层超时杀掉的注入脚本，`finally` 不执行 —— 注入留在盘上。**
  上一轮那次 `t.entry("__global__")` 就这么留下了，症状是两条本模块用例莫名变红
  （`in_flight` 报 0 而断言要 8），而我差点去改用例。**每条注入必须有自己的超时**，
  且脚本被杀之后要先 `git diff` 确认盘上干净，再怀疑判据。
  <br>② **被杀掉的测试进程会一直占着 `target/debug/deps/*.exe`**，此后每次 `cargo test`
  都报 `LNK1104 无法打开文件` —— 而那个错误看起来像「编译不过」，于是注入脚本把**四条**
  全报成「护栏是编译器」。实际是一个残留进程（`tasklist | grep synaroute` 一眼可见，
  `taskkill //F //PID` 清掉即恢复）。**把 LNK1104 当成编译失败会得出完全错误的注入结论。**
  <br>⚠️ **测试里不许裸 `.await` 取槽位。** 注入 ④ 下 `acquire` 会**永远等下去**，
  `cargo test` 被外层超时杀掉 —— 而**挂死比变红糟得多**：它在 CI 里烧满整个 job 的时间预算，
  且长得像基建故障而不是判据失败。两条用例的获取循环都改成 `now_or_never` + 明确 panic 文案。
  <br>⚠️ clippy 拦了一次 `await_holding_lock`（测试里那把串行化用的 std `Mutex` 跨 await）。
  那个 lint 是对的，而**这里压根不需要串行化**：本模块的表**按 key id 分桶**，用独有 id 就天然
  互不干扰。故一并删掉了 `reset_for_tests`（它清**整张**表，反而会踩并行跑的别的用例）——
  这一点与 `quota_window` 刻意不同，理由写在代码里。
  <br>**零棘轮抬高**：`proxy.rs` 净零（两处 acquire 共 5 行，靠压缩探头超时那段既有长注释腾回）。
  当前基线 `cargo test --lib` **1217 passed / 0 failed / 7 ignored**、`npm test` **194 passed /
  28 文件**、clippy 干净、`tsc --noEmit` 干净、`npm run gates` 全绿（棘轮下调 1 项）、
  `npm run build` 的 tailwind 令牌门绿。
  <br>📌 **仍未真机验证**：撞满上限时的实际表现（应当是排队变慢、且诊断报告里「在途」看得到），
  以及它对 CC 多路并发会话的影响（预期无感 —— 若有感就说明 8 定得太低）。
  <br>**浏览器预览逐项验过**：claude-cli 上出横幅 + 「移除这 1 个」；桌面端**不出** `ANTHROPIC_*`；
  codex 出 `CODEX_HOME` 且**无移除按钮** + 那句「目录类不提供移除」；点确认移除 → claude-cli 上
  出结果提示 → 切到 codex **提示不残留**、且显示的是 codex 自己的发现。

- **全链路全业务审查（2026-09-08）**：八条业务链并行 + 对抗式复核，详见
  [docs/14 第二十八节](docs/14-交接与待办清单.md)。六句最要紧的：
  <br>🔴 **`cargo test --lib` 全绿而产品编译不过。** sqlite 抽模块后 `SQL_CHUNK` 的重导出带了
  `#[cfg(test)]`，而两个兄弟模块的**生产**代码在用它 → 测试构型下那行存在（1224 passed），
  `cargo check --lib` 报 3 个 E0432/E0425。**整套测试都证明不了产物能构建出来**，
  抓住它的只有 check/clippy。**收尾必须单独跑 `cargo check --lib`。**
  <br>🔴 **`acquire_with_budget` 写了、文档写明理由、然后没接** —— clippy 的 `dead_code`
  是唯一说话的。它要修的缺陷是真的：两条转发路径都在 `timeout()` **之外**裸 await 取槽位，
  用户配的 30s 变成「排队 N 秒 + 网络 30s」，且整段排队**逃出故障转移 deadline**。
  非流式还有第二层：reqwest 的 `.timeout()` 从 `send()` 起算，故 acquire 必须排在建 `rb` 之前。
  <br>🔴 **还原顺序有两道方向相反的纪律，合成一步必破一道**：假凭据**先于** config
  （危险步骤优先），目录文件**后于** config（反过来 Codex 启动即 `failed to parse
  model_catalog_json`、一个请求都不发）。原实现把三件事整个排在 config 之前。已拆两处，
  判据升级成**钉顺序**（比较字符位置）+ 反向断言。
  <br>🔴 **判据钉写法制造假红，本轮六条都栽在这**：搬代码后三条源码级判据仍扫旧文件；
  `RemoveStatus` 三态重构后两条钉着旧 `Ok(false)` 字面量；文案改成条件句后一条钉着旧字面量
  （另有两条 `!contains("已自动摘除")` 在那个串消失后**恒真**、什么都没查）。
  全部改成钉性质，注入实测仍能变红。
  <br>🔴 **我按一条复核确认的结论加了守卫，写用例时把它证伪了。** 那条说「全员降级会落到
  尾部回 529」，而排序第一位是 `Confidence`、`may_serve == (confidence != Fallback)` ——
  全员 Fallback 时循环**前**那道门已经回 503，压根进不了循环。守卫已撤（**给不可达分支加防线
  不是零成本**：它声称的失效形态会被下一个人当成真的），改成钉那条**不变量**。
  📌 **复核说 CONFIRMED 也可能只是读代码推出来的；写用例比复核硬。**
  <br>⚠️ **两次全量红、单独跑绿，都是进程级串台**：`quota_window::reset_for_test` 清整张表
  （把别的模块刚武装的窗口清掉 —— 串行锁已提到模块级，两边共用）；`should_announce` 的节流键是
  `分类:模型名`（用了别的用例已宣告过的名字 → 那条 warning 被节流掉）。**用例要用独有的模型名。**
  <br>另修：横幅大小写只修了后端（前端 `startsWith` 把它筛掉 → 横幅在唯一该说话的那次静默不
  出现）、「为什么不给删」一句文案盖两种**相反**处置、会话清单把我们自己的 provider 记成原值
  （还原后 Codex 起不来）、预览两处不实文案、跳过候选不落事件。
  <br>基线 **1236 passed / 0 failed / 7 ignored**、`npm test` 197、clippy 干净、gates 全绿，
  **零棘轮抬高（`proxy.rs` 2936 → 2913）**，12 条注入全部有结论。
  <br>✅ **已出包 v0.1.59**（2026-09-08，走 `npm run release:build`，三道产物门全绿）：
  `SynaRoute_0.1.59_x64-setup.exe` 6 865 253 B（sha256 `3b587c3f…98f3b`）+
  `msi` 9 883 648 B，两个可更新产物都已签名、keyid `7A46ECB8087DE26F` 与内嵌公钥一致，
  前端 chunk **7/7** 嵌入。版本号 6 处一致 —— ⚠️ `Cargo.lock` 那处要跑一次 `cargo check`
  才更新（`version-must-be-consistent` 会拦，**别手改 lock**）。
  <br>⚠️ **多会话并行踩了两次**（详见 docs/14 §28.12）：另一个会话同时在改同一棵树 ——
  我加的一条测试被它改对了（我那条断言「两半都必需」是假话），而我的 `ratchet:update`
  把它的中间态锁进基线、反过来拦住了它。**别在别人正在编辑时跑 `ratchet:update`。**
  <br>⚠️ **`smoke:installer` 刻意没跑**：它会静默安装并写卸载注册表项，且要求本机没有正在
  运行的实例（single-instance 插件会让冒烟实例直接退出、连自检行都不写）。留给真机验证。
  <br>📌 **本轮新增两条真机验证 C-26/C-27**（[docs/14 §28.11](docs/14-交接与待办清单.md)）：
  排队计入预算后转发没变慢也没提前超时；手动同步到别的 provider 后「停止」不会把旧对话
  变成打不开的（验之前先备份 `codex-session-providers.json` 与 `~/.codex/sessions/`）。
  <br>🔴 **勘误（2026-09-09）**：这里原写「**未发 Release**（无 tag、无 GitHub Release、
  `latest.json` 未更新）」—— 那说的是 **0.1.59**，而它**始终没有发出去**。本轮连同新改动
  一起发成了 **v0.1.60**（tag + Release + `latest.json` 全齐）。**0.1.59 那个号作废**，
  别拿它去核任何产物。

- **用量实时化 + 零用量新 Key 占位行 + Key 拖放排序（2026-09-09 用户实报）**：原话
  「用量统计也不是实时，新加的key都看不见，然后key顺序调整，希望增加鼠标拖动放置，
  一个一个点太麻烦了」。详见 [docs/14 §29](docs/14-交接与待办清单.md)。四句最要紧的：
  <br>🔴 **「不实时」与「新 Key 看不见」是两个独立缺陷，只修一个都不算好。** 前者是纯前端
  接线缺失（用量页只有挂载 / 手点刷新 / 裸 `setInterval(30s)` 三个触发点，**从没订阅过**
  `useBackendEvent` —— 而日志页与分类页早就在用）；后者是**行集合语义**：`usage_cost::rows`
  是 `usage_totals` 的投影，而正常采集**刻意不建零桶**（`extract_usage` 对空/全零返回 `None`），
  于是没跑过请求的 Key **压根没有行**，手动刷新、重启都一样看不到。
  <br>🔴 **别去调 60s 落盘周期。** 后端在收到 usage 的**同一次调用内**就更新了内存累计，
  `daily_usage_buckets` 连未落盘增量都并进当天桶了 —— 数据早就是新的。顺带修掉两处会把人
  引到那条错路上的注释（`usage_commands.rs` 与 `bridge.ts` 都写着「不含尚未 flush 的增量」）。
  <br>🔴 **占位行的金额是「尚无用量」而不是 `$0`。** 新增 `has_recorded_usage` 一位 ——
  **不能用「四个 token 数是否全 0」代替**，那读不出「我们还没收到任何 usage」。它为 false 时
  不计进「＋N 行未计入」角标、**不给** `unpricedReason`（那张表的每一支都在指挥用户去改配置，
  而占位行没有任何配置需要改）。成因三种（尚未使用 / 流仍在进行 / 上游不回 usage）我们
  **分辨不出**，故 tooltip 是条件句。⚠️ `estimate_cost` 对全零 usage 会算出 `Some(0)`，
  占位行的 `cost_nano` 要**显式清成 None**，否则界面显示 `$0.0000` = 「已经在用、而且免费」。
  <br>🔴 **拖放新增一个 IPC，不循环调「上移」。** 实现在
  [`key_order.rs`](src-tauri/src/key_order.rs)（挂 `store` 下 —— `mutate_and_persist` 是
  `crate::store` 私有的），三个排序入口（设为主 / 上下移 / 拖放）从此共用一套变换。
  循环调 `move_key` 把第 12 条拖到首位 = **11 次落盘 + 11 次 `client_resync`（重写用户的
  `~/.claude/settings.json`）+ 11 次托盘重建**，中途失败留半套顺序 —— 而「跨多位」正是
  用户要这个功能的全部理由。**传锚点 id 不传下标**（拖动期间顺序可能被托盘/磁盘自愈改过，
  那时下标指向的已不是用户看到的那条），也**不回传整列 id**（等于让前端决定顺序）。
  <br>**上下移按钮必须保留**：拖放在屏幕阅读器下不可达，且它是 WebView 里拖放出问题时的退路。
  <br>⚠️ **审查修出 3 条 —— 测试全绿 ≠ 审查过**（我第一轮只报了「测试与门全绿」）：死文案
  `key.dragHint`（我自己刚加的，零使用点）；🔴 **长列表拖到视口外走不动**（容器是
  `overflow-y-auto`，而真实配置有十几条 Key，把第 15 条拖到首位时首位在视口外 —— 已加边缘
  自动滚动，且**滚动过程里要重算锚点**，否则插入线停在滚动开始时那张卡上）；`unreachable!`
  改成返错（那一支今天不可达，**没有测试守着**，注入 `.unwrap()` 实测仍绿 —— 注释里写明了，
  别读成「有判据在守」）。
  <br>🔴 **两条关于判据本身的教训，都是注入抓出来的**：① **钉写法 → 假红**。`client_resync`
  那条门原本 `assert_eq!(sync_after 次数, 7)`，加一个**已经接对了**的新入口就变红 ——
  假红的代价是下一个人把数字一改了事、或把正确的接线撤回去；已改成逐入口检查函数体。
  ② **判据被自己的正则满足**：自动滚动那条写 `/\.scrollTop\s*=/`，而同一函数里
  `if (el.scrollTop === before)` 的 `===` 以 `=` 开头 → 把真正那行赋值删掉照样绿；
  已改成 `[^=]`。**注入不变红时先怀疑判据自己被满足了。**
  <br>基线：`cargo test --lib` **1251 / 0 failed / 7 ignored**、`npm test` **228 / 31 文件**、
  clippy 零警告、`cargo check --lib` 干净、gates 全绿、**零棘轮抬高（8 项下调）**。
  **注入 15 + 5 条全部按预期变红**（含缺陷本体：去掉占位行、把手没接上）。
  <br>✅ **已发版 v0.1.60**：`a571f4b` → master、tag 已推、Release 四平台全绿并 publish
  （Latest / 17 资产 / `latest.json` = 0.1.60）；本机产物门全绿（`setup.exe` 6 878 633 B、
  sha256 `1feeab7a047d54bd…`，keyid `7A46ECB8087DE26F`，chunk 7/7）。
  <br>📌 **新增真机验证 C-33/C-34，另补录 C-35/C-36**（此前散在 docs/14 §27.4 与 §26.5、
  **从没进过 §21.2** —— 后果与编号撞车一样）。

- **更新检查加上定时（2026-09-09 用户实报「多久检查一次」）**：此前**只有启动时静默那一次**
  （`App.tsx` 挂载）加设置页一个手动按钮，**零定时器** —— 也就是说进程活多久都只查过那一次，
  而本应用的常态姿势恰恰是「起了代理就丢后台」（关窗=隐藏到托盘）。托盘常驻好几天的用户中间
  发了新版永远看不到横幅。实现在 [`update_watch.rs`](src-tauri/src/update_watch.rs)，**30 分钟一轮**
  （用户定的数字 —— 先做的 10 分钟版当天就改成了 30，判据里写明了两个值以免又被顺手改回去）。
  <br>🔴 **放后端而不是前端 `setInterval`，理由是本仓已为此付过代价**：`usePolling` 刻意在窗口
  不可见时**停表**（不是跳过一次，是彻底不再触发），而这里要的恰好是「窗口不可见时也继续查」
  —— 用它 = 功能在唯一需要它的场景下不工作；绕开它裸写 `setInterval` = 要赌 WebView2 在
  隐藏/被遮挡时的后台计时器行为，**本机没有取证**。后端已有四趟定时线程（健康探测 / 用量落盘 /
  `balance_gate` / `codex_watch`），前端一条都没有；`balance_gate` 更是从前端**搬回**后端的，
  搬的理由与这里一字不差。
  <br>**必须独立一趟**（同 `balance_gate` 与 `codex_watch` 的三条理由），且**在 `setup` 里起**
  —— 要 `AppHandle` 才拿得到 updater，而 `lib.rs` 顶部那几趟 `std::thread` 都在 Builder 之前。
  用 `tauri::async_runtime::spawn` 而非 `std::thread` + 临时 Runtime：后者一 drop 就把任务连根
  带走（`lib.rs` 里 MCP 自启动那条注释记的正是这个事故）。
  <br>🔴 **只在结论变化时敲门**，且 `Unknown`（查不到）与 `UpToDate`（上游说已最新）**必须分开**
  —— 这是 `Outcome` 要三态的唯一理由：把 `Unknown` 也当成清记忆，那么在 `check()` 时成时不成的
  网络下（墙内常态）序列 `Available(v) → Unknown → Available(v)` 会敲**两次**同一个版本，
  于是前端白打一趟 GitHub，轮次一多退化成「每两轮白打一趟」。同 `balance_gate` 的
  「查不到 ≠ 为零」与 `model_pool::Confidence`。
  <br>**载荷不带版本号**（同 `events.rs` 全模块纪律）：前端收到敲门后自己调 `check_for_updates`
  拿版本与说明，于是「版本号 / 发布说明 / 友好化错误」只有一条序列化路径。代价是那一次多打
  一趟 GitHub —— **只在真发现新版本时才发生**，不是每 30 分钟一次。
  <br>**失败一律静默**（`tracing::debug`）：GitHub 在国内常被墙，`check()` 失败是常态而非异常，
  落事件/发通知会让这些用户每 30 分钟收到一条无行动价值的噪音。手动按钮那条路照旧显示错误 ——
  那是他主动问的。周期**固定 30 分钟、不做成设置项**：`AppSettings` 会被前端整份 `saveSettings`
  覆盖（`userPrefsParity` 就是为此建的），而这里失效方向是「定时检查静默停掉」。
  <br>**8 条注入全部按预期变红**，含 2 条接线判据（第 21 次同类盲区：4 条纯函数用例把
  `lib.rs` 那行 `spawn_background` 删掉照样全绿，而那正是「整个不工作」本身）。
  <br>⚠️ **跨语言那条判据第一版是假的，注入才发现**：写的是裸 `hub.contains("update")`，
  而那个字面量在 `BackendTopic` 的**类型联合**与注释里同样出现 → 把订阅整个改成
  `useBackendEvent(["logs"], …)` 判据照样绿。已改为**先剥注释**（`production_code_only`，
  对 TS 同样适用）+ 钉**调用形态** `useBackendEvent(["update"]`。这是本仓第 6 次栽在这里。
  <br>⚠️ **注入脚本自己栽在 PATH 上**：`execSync` 在 Windows 上走 cmd.exe，而 Git Bash 的
  `$HOME/.cargo/bin:$PATH` 那种冒号写法 cmd 认不出 → **8 条全部报「解析不出测试结果」**，
  看起来像判据集体失效。改用 cargo 绝对路径。**脚本自带的「跑到 0 个用例主动判失败」那道
  防线是它没被当成「仍绿」的唯一原因。**
  <br>⚠️ **腾行又踩了「腾空间是删、不是重排」两次**（本仓记过、我仍然犯）：lib.rs 余量为 0，
  前两次「压缩注释」改完前后都是 N 行、白跑两次门。第三次改成**先跑计数脚本再动手**才真减掉。
  **零棘轮抬高**（lib.rs 仍 1867/1867），事实一条没删 —— 减的全是断句。
  <br>📌 **仍未真机验证 → docs/14 §21.2 的 C-37**（③「关窗到托盘后仍在跑」那一维是这个功能
  存在的全部理由）。浏览器预览**证明不了**这条链：`useBackendEvent` 在非 Tauri 下直接 return。

- **会话页加「打开导出目录」按钮（2026-09-09 用户实报）**：导出后只回显一句路径，用户得自己
  去 `%APPDATA%\SynaRoute\exports` 翻。后端 `open_codex_exports_dir`（`codex_session_ops.rs`）
  + header 上一个常驻按钮。
  <br>**必须由 Rust 端打开**，理由与 `open_log_dir` 逐字相同（shell 插件对来自 JS 的 `open`
  强制 scope 正则校验，Windows 路径匹配不上 → 按钮一点就报错）。**先建目录再打开**：导出目录
  懒创建，没导出过就点会打开一个不存在的路径，资源管理器给的是一个看不懂的错误框。
  <br>🔴 **按钮常驻在 header,不挂在导出结果那条 note 里**：用户上一次导出可能是**上次开应用**时
  做的，那条 note 早没了，那时他没有任何入口找到自己的文件。有判据钉住它落在
  `<header>…</header>` **之内** —— ⚠️ 第一版写的是「在 header 与选中项块之间」，
  注入实测**仍绿**（那个区间跨了统计卡与警告条，几乎什么都满足）。**钉边界要钉元素内部，
  不是「在某两个远隔的东西之间」。**
  <br>`exports_dir()` 收成唯一事实来源（判据钉住 `"exports"` 字面量只出现一次）：两处各拼一次
  的失效方向是「按钮打开了一个空目录」，而用户会据此判定导出压根没成功。5 条注入全部变红。
  <br>⚠️ 过滤器又栽了一次：`cargo test --lib codex_session_ops` 跑到 **0 个用例** ——
  `#[path]` 挂载后模块名是 `ops`，不是文件名。脚本的零用例防线抓住了它。
  <br>**一次导出 = 一个 rollout 文件**，不按 session id 合并（本机那 3 个文件共享同一个
  `session_id`，`payload.id` 也全是父会话的 —— 后者正是 `thread_id` 必须从**文件名末 36 字符**
  推导的原因）。但那一份**曾经是不完整的**，见下一条。

- 🔴 **fork 子会话导出的对话缺开头，已修（2026-09-09，用户选了「拼完整历史」）**：实现在
  [`codex_session_history.rs`](src-tauri/src/tools/codex_session_history.rs)。
  <br>**取证**：fork（文件名带两个 UUID）的首行有 `history_base`，指向**父文件的精确位置**
  —— 本机那条 `{"thread_id":"01a05d15…","end_ordinal_exclusive":53,"end_byte_offset":149117}`。
  也就是 fork **只存分叉点之后**的轮次。而 `to_markdown` 只读单个文件、全仓**无任何代码消费
  `history_base`**（只有一句注释提到它），于是那条 305 行的 fork 导出后从「优化这个快速排序算法」
  开始，父会话的「使用 java 写一个快速排序」不在里面 —— **而文件上没有任何迹象表明它被截断了**。
  <br>🔴 **判据用 `ordinal`，绝不用 `end_byte_offset`**：两者指向同一位置（实测按字节截到
  149117 与 `ordinal < 53` **都得 53 条**，偏移正好落在行边界），但字节偏移在**本仓**会失效 ——
  `files::replace_first_line`（改 provider）逐字节照搬其余部分而首行长度会变
  （`serde_json` 的 BTreeMap 重排键、provider 名长短不同），那条测试的名字就叫
  `rewriting_the_first_line_preserves_mtime_but_changes_the_bytes`。**我们自己同步一次 provider，
  父文件里所有字节偏移就整体平移了**，按它切出来是「半条 JSON + 后面全部」。
  <br>⚠️ **`ordinal` 是全链唯一序号、不是文件内下标**：实测 fork2 首条 `ordinal` 是 **53**（不是 0）、
  末条 357，而它只有 305 条。所以裁剪是 `ordinal < end_ordinal_exclusive`，**不能**「取前 N 行」。
  <br>**拼不出来必须说出来**（父文件被删过 / 成环 / 链超 32 层）：照旧导出手上这份，但在
  **Markdown 里**写明「不完整 + 为什么」。只回界面一句 toast 不算 —— 导出文件会被存下来、
  过几周再看、转发给别人，而 toast 关掉就没了。静默截断正是这次要修的缺陷本体。
  <br>**真机验证**（`#[ignore]` 探针 `assembles_real_rollouts`）：5 个 rollout 里 1 个继承了历史，
  **305 → 357 行**，拼后含父会话最早那句；**带对照组**（不拼时第一句是 `<environment_context>`）。
  <br>🔴 **对照组顺带暴露一条既有缺陷，本轮一并修**：`role == "user"` **不等于「用户打的」**。
  Codex 以用户身份注入 `<environment_context>`（本机 7 处、均 **1274 字符**，内含
  `workspace_roots` 的本机绝对路径 + 整份 `permission_profile`）—— 那正是模块头说「绝不导出」
  的那一类，只是它顶着 `user` 角色把判据绕过去了。**拼装历史把它放大成 2~3 份**且落在文件最
  显眼的开头，既然是我的改动放大的就一起修。判据用**前缀**不用 `contains`：实测那 7 处全部
  独占整条消息（闭合标签后 0 字符），而 `contains` 会把「用户自己贴一段那个标签来提问」也吞掉
  —— 真话被当噪音丢掉，方向更糟（有专门一条用例盯着）。
  <br>`<turn_aborted>` 反过来：那是**真实**发生的事（用户按了停），但原文是给模型看的说明
  （"Any running unified exec processes may still be running…"）。照搬会让读导出的人以为用户
  打了那段英文，故改成一行「⏹ 用户打断了这一轮」。
  <br>**11 条注入全部按预期变红。**⚠️ 其中两条第一次不符合预期：一条是我的锚点缩进写错
  （脚本问题）；**另一条是真盲区** —— 我原以为「不完整」那句有判据守着，而 `history` 那侧的
  用例只查 `asm.incomplete` 字段、**压根不看 Markdown**，于是把 `history_note` 整段删掉
  17 条 ops 用例照样全绿。已补 `an_incomplete_history_is_disclosed_inside_the_markdown`
  与 `the_number_of_merged_segments_is_stated`。**「字段对了」不等于「用户看得到」。**

- 🔴 **上面三轮的代码审查又修出 5 条（2026-09-09，v0.1.61 前）**，其中两条是**我自己写的假话**
  —— 这类最贵，因为它们让下一个人不再去查：
  - 🔴 **「定时检查在跑吗」此前没有任何可查的痕迹。** 第一版用 `tracing::info!`，而 tracing 在
    本仓**到不了任何用户看得到的地方**：默认过滤级是 `info`（故 `debug` 全丢）、`fmt()` 只写
    stdout 而双击启动的 GUI 没有控制台（`log_rotate.rs` 里记着同一件事）、且它**完全不进**
    `logs/*.jsonl`（那些是 `append_event_full` 写的，两条路径互不相通）。
    <br>更糟的是**我给 C-37 写的验证判据说「日志里应有那一行」—— 那是假话**，照它去 tail 永远
    找不到，而找不到的人会判定功能坏了。已改走 `append_event_collapsible`（`system` 组、
    折叠键带版本号），判据与 C-37 都改准。**一个只在界面上闪一下的功能等于不可验证。**
  - 🔴 **「Codex 每一行都有 `ordinal`（本机 383 行实测无一缺失）」是假话** —— 那是只看了 fork
    链那 3 个文件就下的结论。本机第 4 个文件（`history_mode: "legacy"` 的 `guardian_review`
    线程）**28 行全部没有 `ordinal`**。而裁剪判据拿不到序号时会把祖先段整段丢掉，
    `incomplete` 仍是 `None` → 「缺开头且看不出缺了东西」原样复发，只是换了个成因。
    已加兜底（父文件有正文却一行都没留下 → 报不完整）+ 一条用例。
  - 🔴 **发现了第二套继承机制 `parent_thread_id`，取证后确认刻意不认它**：本机 5 个 rollout
    逐个读首行，它**只出现在 `guardian_review` 派生线程上**（`source` 是
    `{"subagent":{"other":"guardian"}}`、`history_mode: legacy`），而那条线程内容自成一体 ——
    正文是权限裁决，父历史是**当成一段文本**喂进去的（"The following is the Codex agent
    history…"），没有 ordinal 截断点、也没有「缺开头」这件事。拿它去拼会把一条内部审查线程的
    输出接到用户对话后面，那是**凭空造出一段对话**。已写进模块头，否则下一个人看到那个字段会
    以为我漏了。
  - **祖先文件改成逐行读 + 提前收手**：只要开头那一段，而 rollout 可达几十 MB
    （`codex_session_fs.rs` 用 `io::copy` 保 O(1)、`codex_session_view.rs` 设字节上限，
    都是同一个理由）。依据是 **ordinal 在文件内严格递增**（本机 5 个文件逐个实测）。
  - **「打开导出目录」把裸路径塞进 note**：那块区域与「已导出到 X」「已删除 N 条」共用，
    一个没有前缀的绝对路径读不出是什么意思。已加 `sessions.openExportsDone`（同
    `settings.logOpened` 的做法）。顺带删掉 2 个死键（`autoSyncSaved` / `indexClean`，
    `0c93483` 加进来就没接过；确认过不是 `t(\`前缀.${变量}\`)` 那类假阳性）。
  <br>**8 条注入全部有结论。**⚠️ 两条教训：① 第一版注入把调用留在**不可达分支**里，源码级
  判据照样命中 —— 注入要真删；② **判据太松被注入抓出来**：`matches("append_event").count()`
  数的是裸字面量，于是一个恰好提到它的**字符串**就能让它变红（注释被 `production_code_only`
  剥了，字符串不会）。已改成数**调用形态** `append_event_collapsible(`。这是本仓
  「判据被自己扫的文本满足」那一族的**字符串版**，此前记的都是注释版。
  <br>**基线**：`cargo test --lib` **1273 / 0 failed / 8 ignored**（连跑 2 次）、
  `npm test` 228 / 31 文件、clippy 干净、`cargo check --lib` 干净、gates 全绿零抬高。
  <br>✅ **已发版 v0.1.61（2026-09-09）**：`68e8b8b` 已推 master、tag `v0.1.61` 已推、
  Release 工作流**四平台全绿并 publish**（Latest / **17 个资产**，与 v0.1.60 一致 /
  `latest.json` 的 version = 0.1.61、**11 个平台条目每个都有签名**）。
  本机产物门也全绿（`setup.exe` 6 894 714 B、`msi` 9 912 320 B、chunk 7/7、版本号 6 处一致）。
  <br>**并且验了「已发布的那一份」而不只是本机那份**：下载 Release 上的
  `setup.exe` + `.sig`，keyid 与内嵌 pubkey 一致、签名对**下载到的内容**数学有效、
  trusted comment 里的文件名也对得上。⚠️ CI 产物与本机产物**字节不同**（不是可复现构建，
  两台机器 + 不同工具链），故不能拿本机 sha256 去核发布物 —— 要核就核签名。
  <br>⚠️ **keyid 有两种表示，别误判成换了钥**：`check-signature.mjs` 报
  `7A46ECB8087DE26F`，而按 minisign 原始字节顺序读是 `6FE27D08B8EC467A` ——
  同一把钥，字节序相反（那道门做了反转）。
  <br>📌 **`latest.json` 里 4 个 macOS 条目的 URL 不含版本号**（`/releases/latest/download/
  SynaRoute_x64.app.tar.gz`）—— 那是**既有形态**，因为 macOS 资产文件名本身不带版本号；
  已与 v0.1.60 逐条对照确认，不是本版回归。核对时别把它当缺陷。

- **会话页滚动/自适应 + Desktop 侧栏被内部线程刷满（2026-09-10 用户实报）**：两件独立的事。
  <br>**① 会话页压根没有高度约束。** 外壳只有 `space-y-4`，而 `App` 的 `<main>` 是
  `flex-1 overflow-hidden` —— 内容一长直接被裁，表现就是用户说的「没有滚动条、页面不自适应」。
  已改 `h-full overflow-y-auto`（整页一起滚）。
  <br>🔴 **我第一版抄了日志页那套「固定头部 + 内层滚动」，那是错的**，别再改回去：那套要求
  头部恒定矮，而本页头部有 6 段（统计卡 152 + 同步区 213 + 两条横幅 132 + 索引审计 156）
  = 实测 **801px**。520px 高的窗口下头部自己就超了整个视口 → 表格区被压到 16px、
  `scrollerClientH` 为 **0**、一行都看不见。头部可能超高的页（设置 / 大脑 / 厂商 / 关于）
  全是 `h-full overflow-y-auto` 这一套。
  <br>🔴 **`max-h-[70vh]` 是 sticky 表头能生效的前提，不是装饰。** CSS 语义：`overflow-x: auto`
  会让 `overflow-y` 一并算成 `auto`，于是**表格容器**（不是页面）成了 sticky 的 scrollport；
  而它此前没有高度约束 → 永远不竖滚 → `position: sticky` **一点作用都没有**。
  实测：加上限之前，表格顶部滚到视口上方 200px 时 `thead.top` 也是 **-200**（跟着滚走），
  而 `getComputedStyle` 照样报 `sticky` —— 类名在、计算值对、行为是空的。
  加上限后实测「表内滚 600 → thead 贴容器顶边（863 vs 864）」。
  ⚠️ **这一条没有机械判据**（要真浏览器量 `getBoundingClientRect`），别读成「有测试在守」。
  <br>**② Desktop 侧栏被 `guardian_review` 刷满。** 那些是 Codex 自己派生的子代理线程，
  `threads.name` 是 **NULL** → `plan_from` 的 COALESCE 回落到 `title`，而那一列存的就是
  Codex 注入给子代理的那段英文（"The following is the Codex agent history…"），
  被我们写进了 catalog 的 `display_title`。
  <br>🔴 **Codex 自己刻意不收它们。** 本机取证：`threads` 3 行（含 1 条 guardian）、
  `local_thread_catalog` 只有 **2 行**，且 `initial_build_complete = 1`、
  `observation_sequence` 已到 37 —— 它扫过了、然后决定不收。我们补它等于把 Codex 刻意
  排除的东西塞回用户眼前。已收进 `catalog::worth_listing`（`thread_source == "user"` 为主，
  标题形态兜底老 schema）。插入与清理共用保守来源判据：明确 user/fork/冲突一律保留；
  只有 known child source、truthy structured source 或 edge/job 正向证据才会按 local host + thread id
  精确删除 catalog 索引行，且写库前先做一致快照；不删 rollout、threads 或正文。
  <br>⚠️ **本机没复现过这个症状**：`todo` 只收 provider ≠ target 的会话，而本机那条 guardian
  早就是 `synaroute`、压根没进 `todo`。用户那台是从官方登录切过来的 → provider 从 `openai`
  改成 `synaroute` → 进 `done_ids` → 被插入。**在本机取证「catalog 是干净的」什么都不证明。**
  <br>**顺带修出第二条**：`plan_from` 的标题表达式漏了 `NULLIF` —— `COALESCE` 只跳过 NULL，
  而 `name` 完全可能是**空串**（Codex 异步生成标题），裸 `COALESCE` 那时返回空串 →
  往侧栏补一条**没有标题的空行**。`view::thread_info` 一直带 NULLIF，这一处漏了。
  <br>🔴 **代码审查又修出两条，第一条是「同一件事两份实现已经漂移」**：
  导出侧 `classify_user_text` 自己写了一份注入判据、只认 `<environment_context>`，
  不认 guardian 那个前缀 → **导出一条 guardian 会话时那段注入被当成用户真话写进 Markdown**，
  而模块头明写「绝不导出」那一类。已改为委托 `view::is_injected_prompt`（现在只有一份实现、
  4 个生产调用点）。第二条就是上面那个 sticky 无效。
  <br>**判据是前缀不是 `contains`**：后者会把「用户自己贴那段来提问」也吞掉 —— 真话被当噪音
  丢掉比多留一段噪音糟。有反向用例钉着。
  <br>⚠️ **演示数据里那条也改了**：`mockData.sessions.ts` 原先硬编码那段注入文本，
  而浏览器预览是本仓验布局的**唯一**手段 —— 留着一个后端已不可能产出的界面，
  拿它当判据会得出错的结论（本轮差点）。
  <br>**9 条注入全部按预期变红**（7 条前一轮 + 2 条审查轮），含缺陷本体三条。
  基线 `cargo test --lib` **1277 / 0 failed / 8 ignored**（连跑 2 次）、`npm test` 228 / 31 文件。

- **用量统计重做 + 在线单价表（2026-10-12~13，用户实报「价格表该更新、用量统计得不对」）**。
  真机验收在 [docs/14 §21.2](docs/14-交接与待办清单.md) 的 C-52 / C-53。
  <br>🔴 **「统计得不对」的主因不是价格表**：一条 Key 只按**一个代表模型**估价，于是同一条 Key 上的
  贵模型（实测 gpt-6-astra）被低估约 50 倍。账本改成 v4，按 (分类, Key, 真实模型) 记账、逐格估价
  （[`usage_ledger.rs`](src-tauri/src/usage_ledger.rs)）；升级前没记模型的旧行仍按代表模型估并标「≈」。
  ⚠️ **v4 文件会让 0.1.74 及更早版本对它只读** —— 版本门刻意如此，否则旧程序会用空数据 + 旧版本号
  把它覆写清零。另两条独立的「数字不对」：按 UTC 切天、「本周 / 本月」是滚动 7 / 30 天（改本机时区 +
  日历周期，旧的 UTC 桶原样保留、不重切）；跨协议流式 Chat↔Responses **两个方向从不入账**，其余
  OpenAI 上游把缓存 token 重复算进输入。
  <br>🔴 **删除只在真落了盘之后才忘掉墓碑**；写失败记一笔 `must_rewrite` 欠账，下一轮 flush 增量为空
  也要写 —— 否则删除只发生在内存里，重启后原样复活。
  <br>**在线单价表**（[`pricing/online.rs`](src-tauri/src/pricing/online.rs)）：每天经 jsDelivr 拉
  LiteLLM 公开价格。合并规则是**最长片段命中、同名内置赢**：实测两边共有 108 个型号、101 个一致，
  其余 7 个以官方页为准；在线表只在名字**更具体**时才赢（日期快照、被钉在父型号上的新子型号、
  内置表没取证的整族）。三条边界：只认 `litellm_provider` 是厂商**自己** API 的条目（同一模型挂着
  几十个转售渠道、价各不同）；分档取「门槛 ≤256K 的最贵一档」（恰好复现内置表的全部取舍）；在线
  片段必须从词首命中。失败沿用上一份、不落事件（jsDelivr 在部分网络下时好时坏）。
  <br>🔴 **新增任何外发请求都要同步改隐私政策**：`site/src/content/{zh,en}/privacy.md` 写着
  「除此之外没有任何外发请求」，官网安全区与 README 也各有一句。这次三处都改成了三类 —— 漏一处
  就是对用户的书面承诺失实。**官网改了源文件、没部署。**
  <br>⚠️ **原型阶段又栽在 `node -e` 上**：正则 `\d+` 被吃掉反斜杠，256K 分档规则静默不生效，
  一致率从 101 掉到 94，看起来像规则本身不行。CLAUDE.md 已记过「一次性脚本一律写文件」，这是重犯。
  <br>在线模块 17 条故障注入全部变红；有一条第一次报「编译不过」是**注入写法**的问题（删掉唯一的
  `push` 后 `Vec` 推不出元素类型），改写后变红。另补了一条非 ASCII 片段的回归：`match_at` 逐字节
  推进，手改过的缓存里塞一个中文片段会在字符中间切片 panic —— 而那是转发热路径（预算闸门每请求查价）。
  <br>📌 **刻意未做**：在线表没有开关（检查更新也没有，口径一致；真要加须走 `AppSettings` 并过
  `userPrefsParity`）；Anthropic 1h 缓存写入未按 TTL 拆价；大脑聚合的用量仍不带模型名（按代表模型估）；
  历史 UTC 日桶不重切。
  <br>**随 v0.1.75 发出**。发版时把工作区里另一轮**未审过**的 Laya 改动（6 个文件：`scripts/laya/*`、
  `decision/laya_{policy,windows}.rs`、`LayaLocalPanel.tsx`；内容是安装器显式失败码 + 缺 Python 时从
  python.org 下载并验签安装）**刻意排除**在外：先存档 + stash、发版后原样还回工作区，仍未提交。
  它会让安装器去下载并执行一个程序，不该没人看过就随自动更新推给所有用户。（2026-10-20 已审查，见下方「Laya 本地部署审查」条。）`ratchet:update` 是在
  stash 期间跑的（9 项下调）—— Laya 那 6 个文件都不在冻结名单里，不受影响。

- **大脑聚合 · Laya 本地部署审查（2026-10-20，仍未提交）**：修了 6 条，10 条故障注入全部变红。真机验收见
  [docs/14 §21.2](docs/14-交接与待办清单.md) **C-55**。四条可复用的结论：
  <br>🔴 **Windows 上「127.0.0.1:P 绑得上」不代表端口空闲**（实测，跨进程）：另一个程序监听 `0.0.0.0:P`
  或 `[::]:P`（`python -m http.server 8000` 默认双栈）时，裸绑 `127.0.0.1:P` 照样成功，并**抢走**它的本机流量。
  判据改为「只 bind 不 listen 做预留 + connect 探测」（`laya_windows::pick_port`），脚本启动前再查一次。
  <br>🔴 **hyper-util 把 Windows ProxyOverride 的 `127.*` 当域名**，`127.0.0.1` 默认走系统代理（本机 Clash Verge
  的标准列表就是这样）。判断服务 `query()` 现对 loopback 端点 `.no_proxy()`；健康检查一直是 no_proxy，于是
  「状态运行中、每次判断都失败」。✅ 转发主链路同一问题已在第三轮修掉（见下）。
  <br>🔴 **40 行运行记录曾被每秒一次的 `GET /health` 访问日志占满**，崩溃时看不到原因、分类也失真；托管启动现设
  `LAYA_LOG_LEVEL=warning`。另：信息行里的「无需安装 winget」让此后的 pip 网络错误被归成 python，这是第二次
  栽在「提示文案命中分类关键词」上 —— 已加判据从 `start.ps1` 抽全部提示行逐条分类，并核对每个 `[tag]` 都是显式码。
  <br>🔴 **判断质量没有达到「自动」这个名字**（本机 laya-multilingual、10 条中英任务、生产问句）：只有 3 条过 0.70
  阈值且全是 `low`（含 2 条中等任务被降档），`high` 从未过阈值，短事实问题多判 `unknown`；约 1024 token 以上
  的输入一律截断回退。延迟不是问题（短句约 190 ms、截断长文约 1.8 s，冷启动约 10.6 s）。自动模式实际只会降档。
  （这是第二轮的结论；第三轮已改为只升不降，见下。）
  <br>扩到 36 条后结论不变：会诊判断采用 3/36（1 条 low→low、2 条 medium→low），原生档位判断 0/36；常驻内存约
  1.6 GB。界面与 README 已如实写出。换问法（noul「是否需要深度推理」）对 high 档区分明显（均值 0.76 vs low 0.21）
  但两端重叠，36 条不足以换生产问句 —— 是提案，不是结论。
  <br>**第二轮（同日）补做**：下次安装/修复前清理未被指针引用的 `env-<id>`（只认 `^env-[a-f0-9]{32}$`、跳过链接；
  实测 5.1.26100 的 `Remove-Item -Recurse` 只删链接本身，跳过是为了不依赖这一点）；卸载勾「删除应用数据」时
  `RMDir /r "$LOCALAPPDATA\SynaRoute\laya"`（makensis 编译通过，未真机卸载）；模型固定 `LAYA_REVISION`：
  完整缓存快照优先、否则用已验证提交 —— Hub 不可达时冷启动 33 s→12 s，且已装环境不再联网；
  已安装时按钮直接启动并带 `-NoInstall`（脚本据此拒装 `[install]`，所以 Rust 的检测只是提示）；
  本地服务未运行时运行日志写明原因。⚠️ Tauri 把前端 `noInstall` 映射到 Rust 的 `no_install`，改名会静默变成
  `None` = 不经同意就安装，已有判据钉住。
  <br>**自动启动改为用户设置（同日，用户定）**：面板开关「随 SynaRoute 自动启动本地服务」，**默认关**，存数据目录
  `laya-local.json`（受 `SYNAROUTE_DATA_DIR` 隔离 —— 冒烟实例看不到真实偏好；不进 `config.json` 故不随导出、
  也不受前端整份 `saveSettings` 覆盖）。三条边界：① 启动时只走 `start_on_launch` = `-NoInstall` + **只用上次健康
  通过的端口**（`ready_endpoint`，只在健康检查通过时记录）—— 没人在看就没人保存新端口，换端口会让已保存的设置
  指向占用旧端口的那个程序，故宁可失败（`[port]`，面板给「重试」）；② 开关只写偏好、**绝不当场启停**；
  ③ 所有命令经 `complete()` 回填 `installed`/`autostart`，否则点一下按钮后开关会闪一次。16 条注入全部变红。
  <br>⚠️ 判据自查又抓到一条恒真断言：`launch.contains("start_on_launch()")` 被**钩子自己的函数名**
  `autostart_on_launch()` 满足，删掉真正的调用照样绿 —— 已改钉限定调用 `windows::start_on_launch()`。
  <br>🔴 **隐私政策漏了两类外发，已补（源文件，官网未部署）**：「动态思考」把问题文本发给所选判断服务（v0.1.74 起就有），
  一键部署 Laya 从 python.org / PyPI / PyTorch / Hugging Face 下载。10-13 那轮把政策改成「只有三类」时只加了
  自己那一类、没从代码清点 —— **改隐私政策要从代码清点全部外发，不能只补本轮新增的那一类**。三处同步改了：
  `site/src/content/{zh,en}/privacy.md`、`site/src/i18n/{zh,en}.ts` 的 `security.network.desc`、README。
  <br>**第三轮（同日，用户「全部处理」）**，四条可复用的结论：
  <br>🔴 **Laya 改为只升不降**（`decision/laya_judge.rs`，会诊与原生档位共用）：只问「是否需要深入推理」（noul），
  ≥0.75 且未截断才提到 high。阈值在 18 条上标定、36 条留出集上验证：hard 12 条提了 4 条，其余 24 条误提 1 条，零降档
  （旧的分级问句在同一组上采用 3 条、其中 1 条是有害降档）。**别再改回分级问句** —— 它的失效方向是降档。
  <br>🔴 **MCP stdio 一跳一直经系统代理**：子进程转发到主应用 `127.0.0.1` 的两个 reqwest 客户端都没 `.no_proxy()`。
  Clash 在本机所以碰巧可用；远端代理连的是它自己那台机器的 loopback，每次工具调用都失败。转发主链路同理
  （本机 Ollama / 局域网中转）。已收成 `upstream::bypasses_proxy`：本机地址一律直连，Windows `ProxyOverride` 按 WinINet
  语义补上 `127.*` / `<local>`；客户端按目标地址选直连或代理孪生，**不再有不带地址的 `shared_client()`**（新调用点
  漏掉这一步会编译不过）。⚠️ 注入抓到一条真盲区：把例外列表从 URL 级判定里拿掉，测试照样绿（它们直接调匹配函数）——
  已抽出 `bypasses_with(url, rules)` 补判据。
  <br>🔴 **依赖锁定**：`scripts/laya/requirements.lock.txt` 45 个包逐个 SHA-256，`--require-hashes --only-binary :all:`；
  新环境只用 3.12 x64（旧的 3.10–3.13 环境照常运行，避免逼用户重装）；Python 安装包核对 python.org 公布的 SHA-256；
  模型在已验证版本下设 `LAYA_SHA256_DIGESTS`（实测错摘要即拒载，正确约 0.4 s）。锁由 Rust 嵌入、写在托管脚本旁。
  <br>🔴 **Python 安装中途的停止推迟到安装结束**（`SYNAROUTE_CRITICAL` 标记，最多 10 分钟后强制；应用退出不等）。
  另：可选 hf-mirror.com 镜像（默认关，仍核对摘要，隐私政策已补「第三方镜像」）；PAC；按磁盘合计空间（首次约 3.5 GB，
  不再一刀切 6 GB）；Arm 需 Win11；替换远端判断服务或已存密钥前确认；其他分类只在指向本服务旧端口时跟随。
  35 条注入 34 条变红、1 条暴露上面那个盲区并已修；真实冒烟通过（硬任务得分 0.86）。真机验收 C-55 ⑮~㉑。
  <br>**仍未做**：中途取消 Python 安装的半装状态未真机实测（已改为推迟停止，不再可能被我们打断）。
- **刻意不修的项**（别当成遗漏重复劳动）：SmartScreen 签名告警、`retrieval.rs` 的 `cwd` 白名单、
  请求日志存明文对话（默认关闭）、**后端返回给界面的消息是中文硬编码**（93 个 `.rs` 文件都是
  这个形态，英文界面下不翻译 —— 改它是一次大重构，与本轮无关）

- **自有诊断响应头已上线（2026-08-23，借鉴 OmniRoute 的 `X-OmniRoute-*`）**：
  `X-SynaRoute-Decision`（`key=… ; model=… ; attempts=… ; latency_ms=…` 一行可粘贴）
  + `-Key` / `-Key-Id` / `-Model` / `-Attempts` / `-Latency-Ms` / `-Upstream-Status`
  / `-Request-Id` / `-Version`。实现在 [`route_meta.rs`](src-tauri/src/route_meta.rs)。
  <br>此前**一个自有响应头都没有** —— 客户端拿到回答却无从知道走了哪条 Key、切了几次。
  对本项目还有第二重价值：**这是唯一能从「用户真实进程」取证的通道**，
  不受 MSIX 包身份影响（Claude 自己启的实例活在虚拟宇宙，其表现不代表用户）。
  <br>**结构上不可能漏挂**：`handle_request` 拆成了 wrapper + `handle_request_inner`，
  头在**唯一出口**挂。inner 有 8 个出口（模型发现/单模型检索/gateway 侧端点/读体失败/
  短路窗口/无候选/成功×2/全失败），「记得在每个出口调一次」是必然会漏的纪律，
  而漏掉的表现是静默的。有一条测试专门打非转发出口来锁住这个结构。
  <br>🔴 **头里允许携带什么有一份清单**（模块注释），且 `header_name_set_is_frozen`
  那条测试冻结了头名全集 —— 加头会变红，强制过一遍清单。**禁止**放 `base_url`
  （部分中转站把令牌放在 URL 路径里 → 等于把密钥回显给下游，`RouteMeta` 故意不留 url 字段）、
  密钥、错误消息。
- **弹性分层：新增第二层「单模型锁定」（2026-08-23，借鉴 OmniRoute 的 Model Lockout）**：
  此前只有一层（Key 级 `breaker_until`），于是**补全端点的 404**（中转站「这条 Key 的某个模型
  没开通」的常态）三次之后把整条 Key 打停 60 秒，连它本来能服务的模型一起误伤。
  <br>层间归属判据收在 `proxy::failure_scope`（**单一事实来源**，别在 health.rs 复制一份）：
  补全端点 404 → 模型级；401/其余硬 4xx → Key 级；400/422/408/409/429/5xx → 谁都不罚。
  <br>**403 刻意仍归 Key 级**：它有歧义（可能是「套餐不含该模型」也可能是「Key 被封」），
  而没有本项目自己的取证支撑把它划到模型级 —— 要改先拿到用户机器上中转站的实际响应体，别按推测改。
  <br>锁的键是**上游真实模型名**，不是对外名（同一条 Key 上多个对外名常映射到同一真实模型，
  锁对外名换个别名就绕过去了，而且失效是静默的）。退避 120s 起、×2、夹到 30min；
  一次成功 `fail_count` 减半、到 0 删条目。
  <br>**升级阀门**：同一条 Key 上同时锁着 3 个不同模型 → 武装 Key 级熔断。这是分层的配套代价 ——
  模型级刻意不罚 Key，那么一条「什么都 404」的 Key 会永远赖在候选池首位。
  阀门只数**仍生效**的锁（不数过期残留），否则历史累计锁过 3 个就会被永久反复熔断。
  <br>**模型被锁会落一条可折叠事件** —— 不落的话这一层对用户完全不可见
  （只看到第一次故障转移，之后那条 Key 被静默跳过）。
  <br>顺带改了 `record_live_success`：`fail_count` 从**清零**改成**减半**。清零留了一个洞——
  「三次里坏两次」的 Key 永远熔断不了。`breaker_until` 仍一次成功就清空，
  故「恢复的 Key 立刻回到候选池」这条性质不变。有 `a_flapping_key_eventually_trips_the_breaker`
  一条测试专盯这个洞。
  <br>**注入验证**：上述两项共做了 22 条故障注入，全部确认「去掉修复后对应测试变红」。
  其中 3 条第一次注入时「仍绿」，两条是我的 sed 写了多行模式**根本没改到代码**（假阴性），
  一条是**真的测试盲区**：`steps.min(20)` 防的是 `1i64 << 64` 的**移位 panic**（会崩在转发热路径上），
  而用例只把计数推到 33、压根没到边界。已改成推过 64。**教训同 `db_copy_path` 那条：
  注入不变红时先怀疑用例没压到边界，别当成脚本没问题。**
- **大脑聚合 MCP：分类改由「接入时」写死，不再问模型（2026-08-24，用户报的 bug）**：
  症状是客户端调 `synaroute_ai` 时反过来问用户「当前是哪个工具分类」。根因不是提示词 ——
  **服务端真的分辨不出调用方**：桌面端与 Codex 的注册形态一字不差（都是
  `command=<exe>, args=["--mcp-stdio"]`），且都转发到同一个 `/mcp`，于是只能靠
  `category` 参数当拐杖，而**模型不可能知道自己活在哪个客户端里** —— 省略即被默认成
  `claude-cli`：用错 Key 池、额度记在别的分类头上、**Codex 的聚合日志一直落在 Claude CLI 页**。
  <br>分类在「接入」那一刻本就是已知的（那时是我们自己在写客户端配置），故写进注册本身：
  CLI 的 url 写成 `/mcp/claude-cli`；两个 stdio 端的 args 加 `--mcp-category=<分类>`，
  子进程读自己 argv 后翻成同样的路径段转发 —— HTTP 与 stdio 共用**一套**解析。
  schema 里的 `category` 已摘掉（它一在，模型就会问）。
  <br>**优先级**（`mcp::resolve_caller_category`，单一决策点）：路径段 → `arguments.category`
  （仅兼容旧配置/手写 curl）→ 旧版 stdio 哨兵段 `_stdio` 在「桌面端/Codex」里排除出唯一那个
  → `claude-cli`。后三档各落一条**每次运行每分类只一条**的可见事件（不节流就会把有用事件
  挤出 `MAX_EVENTS` 环，与已修过的「短路窗口每次重发记一条」同一个坑）。
  <br>**刻意不做**：认不出就报错。升级后应用启动 `rewrite_registered_clients` 已自动重写三端
  配置，但客户端要**重启一次**才读到；那段窗口里报错=工具直接不可用，代价不对称。
  <br>**结构上的连带改动**：`mcp.rs` 当时 889/900 顶着新文件上限，故把 stdio 层拆成
  `mcp/stdio.rs`（`mcp::stdio` 子模块）。**没有抬高任何棘轮上限**，`SettingsPage.tsx` 反而
  1907→1900。设置页那个复制框也从裸 `/mcp` 改成按分类三条（抽出 `McpAddressList.tsx`）。
  <br>**注入验证 14 条全部变红**，其中**两条**第一次注入时仍绿，都是真盲区：
  ① tools.rs 那侧只验证「给它带分类段的 url 就会写下去」，而「谁决定 url 带不带分类段」
  在 service 层，改回裸基址它照样全绿 → 补了
  `client_url_round_trips_through_caller_from_path`；
  ② **`handle_http` 里「取 path → 传给 dispatch」这一步接线**压根没人覆盖 ——
  把它硬编码成 `McpCaller::Unbound`，全套 776 条**全绿**，而那就是本缺陷本身
  （每个客户端都静默退回 claude-cli）→ 补了 `handle_http_derives_the_caller_from_the_request_path`
  （真 bind 端口 0 起 HTTP、直接挂 `handle_http`；**刻意不走 `McpManager::start`**，
  它会写 exe 同级端口文件、与那条端口文件用例抢同一个文件 → 会引入偶发红）。
  <br>**教训**：单元覆盖了「解析函数」和「分发函数」不等于覆盖了**两者之间的接线**，
  而接线漏了的表现恰恰是静默的。同 CLAUDE.md 里 `route_meta` 那条「记得在每个出口调一次
  是必然会漏的纪律」。
  <br>另加一条**跨语言**判据 `tests/mcpEndpointParity.test.ts`：前端那份地址与 Rust
  `mcp::client_url` 分叉时变红（编译器管不到这条缝，而分叉是静默的）。
- **用户报的四条已全部修完（2026-08-26）**，逐条记结论与判据：
  - **Codex 401 `Incorrect API key provided: synarout***roxy`** —— 真因**不是**旧注释写的
    「provider 表被丢掉而选中项留着」。隔离 `CODEX_HOME` 实测（codex-cli 0.148.0-alpha.9）：
    顶层 `model_provider` **键整个缺失**才会回落内置官方地址、拿 auth.json 里我们的占位符去打
    `api.openai.com`（逐字复现了用户那句报错）；而「选中项悬空」Codex **启动即硬报错
    `Model provider ... not found`、一个请求都不发**；`[model_providers.openai]` 想覆盖内置 id
    直接 `reserved built-in provider IDs` 拒启动（**这条路已证伪，别再试**）。
    <br>🔴 **决定性判据：`experimental_bearer_token` 优先于 auth.json，且 0.148 没有凭据门禁**
    （本地探针抓 `Authorization` 头，四种组合全测过）—— 即**转发链路上** auth.json 不参与鉴权。
    <br>🔴 **勘误（2026-08-31，详见下文「Codex 平台功能绕过 provider」一节）**：这里原先接着写
    「占位符在正常接入时**从不外发**、**本版起不再写 `auth.json`**、登录态从此完全不被触碰」——
    **那三句今天全错**。它们记的是同一天里的**第一次**改动，而**第二次**改动把 auth.json 写回来了
    （删掉它 CLI 照跑、桌面端卡在登录页；`apply_auth_at` 里有 `getAuthStatus` 的逐形态实测表）。
    现在的事实是：**每次接入都写**占位符，且在无可用凭据 / OAuth 已过期时**整份覆盖并备份原件**
    （用户盘上那份 `auth.json.synaroute.bak` 就是被覆盖掉的登录态）。
    <br>这条错记**已经害过一次**：08-31 用户报同一句 401 时，按它推出的第一反应是
    「auth.json 不该被写 → 一定是旧版残留或漂移」，方向错。而 08-30 那轮其实已经半修正过它
    （下文「工具配置预览」那条写着「『不写 auth.json』本来就与 `apply_auth_at` 矛盾」），
    **却没回来把源头这句删掉** —— 修分叉时要顺着引用链把所有副本都改掉，只改最近那一处不够。
    <br>2026-08-02 那条旧判据（「`requires_openai_auth=true` 必须配套 auth.json，否则停在登录页」）
    对当前版本不成立；取舍不是赌版本，是**代价不对称**：万一某版本仍要凭据，它报的是
    `no Codex credentials were found · Run codex login`（响亮、可自助、OAuth 完好），
    而写占位符的代价是把假凭据发给第三方 + 一句指错方向的报错。
    <br>🔴 **`requires_openai_auth = true` 必须写，别再顺手删**（2026-08-26 用户报障后改回）：
    本轮曾一度删掉它，理由写的是「它把 Codex 推向 auth.json 那条凭据链」—— **那个理由是错的**。
    5 组探针实测（三种写法 × 有无 auth.json）：只要 `experimental_bearer_token` 在，
    `true`/`false`/省略三者发出的 `Authorization` 头**逐字节相同**、都不读 auth.json，
    也就是写它**零代价**。而不写它有代价 —— 用户报的升级公告：新版 Codex 不再允许自定义 provider
    在 `requires_openai_auth = false` 时继承 auth.json 鉴权，报 `API_KEY_REQUIRED` / 401，
    官方解法就是改成 `true`。
    <br>✅ **那条公告已在 0.151.0-alpha.7.1 复现（2026-08-31，用户贴出公告原文后重测）**：
    确切版本是 **0.149.0** 起。`false` + **无 bearer** + 有 auth.json 现在**一个
    `Authorization` 头都不发**（0.148 时是继承 auth.json —— 模块头矩阵第 5 行已按实测改）。
    **所以它不再是「万一」，是已经发生的行为变更**，只不过我们因为总写 bearer 而没被碰到。
    <br>🔴 **同一轮 5 组探针钉死一条否定结论**：`true`/`false`/省略 × 有无 bearer，
    **没有任何一组**回落到 `api.openai.com`，五组全部打到 provider 的 base_url。
    也就是说「用户看到 URL 是 `api.openai.com`」这个现象**排除**了本字段作为成因 ——
    那只可能是顶层 `model_provider` 缺失，或平台功能那条路。别把这两件事混起来
    （2026-08-31 用户按公告推测过一次「启用后应该是 false 吧」，方向正好相反）。
    三条旁证也都指向 `true`：cc-switch 生成的生效配置、用户自己那份能用的
    `[model_providers.custom]`、官方升级公告。
    <br>**这个字段的语义已经变过两次**（08-02 一次、08-26 一次），故它也进了 `is_intact`：
    被外部改成 `false` 或删掉即判「不完好」→ 漂移告警会报、下一次接入自动纠正回来，
    用户不必自己去 config.toml 手改那一行。有 `requires_openai_auth_is_written_as_true`
    与 `intact_requires_our_endpoint_and_our_bearer` 两条测试钉住（各做过故障注入）。
    <br>另修：`obj.len() == 1` 那个占位符判据被 `codex login --with-api-key` 写出的
    **两字段**形态击穿（失效方向是**静默放行**，三道守卫同时哑掉）；
    `is_intact` 只查 base_url **非空**（指向第三方或已死旧端口都判「完好」→ 漂移告警永不发出）；
    `with_rollback` **不含副文件**（`.bak`/`.synaroute-created`）→ 一条**数据丢失级**链路：
    回滚留下 marker → 用户重新 `codex login` → 下次 apply 跳过备份 → 还原时按 marker 删文件
    → ChatGPT 登录态永久消失且盘上无副本。漂移告警改成按形态分支（回落官方/选中他人/
    选中项悬空/我们的表指向别处/`--profile` 旁路/遗留 `profile=` 键），
    **每支说的都是那个形态下 Codex 实际的行为** —— 指错方向的告警比没有告警更糟。
    <br>代码抽到 `src-tauri/src/tools/codex.rs`（tools.rs 棘轮余量为 0）。
  - **用量统计「花费」列算不出来** —— 是两件独立的事叠在一起，**修一件用户看不到变化**：
    ① 大脑聚合的 6 处 `append_event_full` 把 `key_id` 全传 `None`，而累加器键是
    `(分类, key_id.unwrap_or_default())` → 全落进 `(分类, "")` 那个桶 → 用量页显示「（系统级）」、
    查不到 Key 就取不到代表模型与倍率 → 金额恒「—」。**key_id 在那 6 处全都在作用域里**
    （`keyId::model` 引用 / `BrainMember.key_id`），不是拿不到、是记账时扔了。已加
    `ref_key_id` + `MemberCallMeta.key_id`，并有**源码级**判据
    `aggregate_usage_is_never_recorded_without_a_key` 盯着（「记得传 key_id」是必然会漏的纪律）。
    ② 单价表停在**退役价**：`("opus", 15.0, 75.0)` 是 Opus 4/4.1 的价，现役 4.5~5 是 $5/$25
    → 全仓金额恒为真值 **3 倍**（拿用户真实 usage.json 实算过：$13772 vs $4590）；
    `claude-fable-5` 落到裸 `claude` 的 $3 → **低估 3.3 倍**；无归一 + 裸 `contains`
    让 `gpt-4.1-nano` 命中 `gpt-4` → 输入价**高估 100 倍**；整个 gpt-5/o 系压根不在表里（Unknown）；
    `PricingSource::Exact` 在现实中**不可达**（内置表只有 9 条全等匹配的退役名）→ 每行都带「≈」，
    两个视觉档位退化成一个。
    <br>重建为 `pricing/{mod,table}.rs`：**归一（`.`/`/`/`_` → `-`）+ 最长片段命中**
    （表序不再是语义的一部分），家族兜底行 = `FAMILY_FLAGSHIP` 显式指向的**现役旗舰**，
    缓存价按厂商实测比例显式给值（DeepSeek 0.033×、gpt-4o 0.5×…，写死 ÷10 对多数厂商偏 2~5 倍）。
    六条**机械不变量**各带故障注入：表序无关 / 覆盖名单不落 Unknown / 兜底=旗舰 /
    旗舰必须在役 / 片段不跨厂商误吃 / 免费行不被家族兜底开账单。
    <br>「—」的四种成因（聚合无归属 / Key 已删 / 无模型名 / 模型不在表）分开报，
    **只有第三种**才给「去设默认兜底模型」那句 —— 旧文案对另三种都是假话，会把用户送去做无效操作。
    「累计花费」那格加「＋n 行未计入」角标（此前静默丢掉无价行，标着「累计」却不是总计）。
  - **内置厂商 6 → 33、图标 32 个真 logo**：每条 `base_url` 都做过**可证伪的探测**
    （bogus key 打 chat 端点，**401/403 = 路由存在、404 = 不存在**）—— 比读文档可靠，
    好几家文档自身就不自洽。坑都记在 `vendors.rs` 模块头：Groq 是 `/openai/v1` 而 DeepInfra 是
    `/v1/openai`（恰好相反）、Fireworks 把模型名的小数点写成字母 `p`、SiliconFlow 的 `Pro/` 前缀、
    Together 与 Novita 同款权重的 id **大小写不同**、Ark 的 `model` 很多账号要填「推理接入点 ID」、
    讯飞要填 APIPassword 而不是 APIKey:APISecret 那一对。
    <br>🔴 **2026-12-25 起内置只剩 23 条**（用户要求：除了魔法家族，其他非大公司的全部移除）：撤下 11 家
    中转、托管平台和小厂商，上面 Groq / DeepInfra / Fireworks / SiliconFlow / Together 那几条坑已随条目移出
    模块头。名单由 `only_approved_vendors_are_built_in` 钉住，别为了「齐全」再加回去；老配置里的由
    `vendors_retired.rs` 处理（没用过的移除，在用的转为自定义），启动时和导入备份后各跑一次。
    <br>拿不到权威来源的一律 `context_window: None`（语义是「未取证」，不是「无限制」）。
    <br>🔴 **`builtin_seed()` 只在 `vendors.is_empty()` 时注入** —— 不补迁移的话
    「加了厂商但老用户看不到」，是个典型静默失效。已补「升级时补入新增内置项、
    不覆盖用户改过的、不复活用户删掉的」，并有回归测试。
    <br>深色模式下纯黑品牌（OpenAI/Kimi/xAI/Cohere/Meta）改走浅灰前景 + 深色底片，
    不再有「看不见的图标」。
  - **官网 Safari/iOS 15.0~15.3 整站白屏**（用户点名的「苹果浏览器」）：`marked` 用了 15 处
    `Array.prototype.at`，那是 **15.4+** 才有的 API，而 Vite 的 build target 只降**语法**、
    esbuild **从不补 API**。React 18 对未捕获的渲染异常会**卸载整个 root** →
    实测比预估更糟：白屏之后**连首页也回不来**（root 已空）。修法是 polyfill + 把
    `ErrorBoundary` 放在 `<Outlet/>` 外 / Header·Footer **内**（出错也还能自己导航走）。
    <br>顺带把 build target 与 browserslist 写死（原先靠 Vite 默认值、会随版本漂）——
    browserslist 一加，autoprefixer 立刻补出 **`-webkit-backdrop-filter`**，
    此前整份 CSS 里一个都没有，也就是说 Safari < 18 的顶栏毛玻璃**从未生效**。
  - **新增两条跨语言判据**（编译器管不到、分叉是静默的）：
    `vendors::tests::every_vendor_id_appears_in_the_frontend_brand_keywords`（内置厂商
    在前端认不出 → 界面退化成首字母块）与 `tests/vendorSeedParity.test.ts`（演示数据的厂商清单
    与 Rust 分叉 → **官网截图会对外少报 27 条**，因为那些图就是从演示模式截的）。
    后者的**边界写在测试头部**：只比 id/base_url/协议，不比预设模型 ——
    一个部分为真的判据必须把边界写明。
  <br>⚠️ 零一万物的关键词**刻意不收裸 `yi`**：`resolveBrand` 是子串匹配，
  `yi` 会把 `gemini` / `claude-opus` 这类名字误判成零一万物。
- **换机注意**：`secrets.enc` 由 DPAPI 绑账户、**不可跨机器搬运**；本文档里的绝对路径都是旧机器实测值
- **判据取证方法**：如何反查 `claude.exe` / `codex.exe` 的字段与内嵌官方 gateway 规范
  （本轮所有「客户端认什么字段」的结论都出自此，不是文档推测）

## 官网搜索索引硬规则（2026-11-18 更新）

**当前实现**：`67a9639` 起，根网址 `/` 直接返回 HTTP 200 和完整英文首页正文，不跳转，
canonical 指向 `/en`。2026-11-18 起各页页脚都链接另一语言的同一页，未知路径保留原网址并显示
`noindex,follow` 的 404。下面的规则以此为准；旧版要求的 `/` 跳转 `/zh` 已废弃，不得恢复
meta refresh、JavaScript 跳转或按浏览器语言重定向。

- **根入口不跳转**：`/` 与 `/en` 正文相同，canonical 都是 `/en`，`x-default` 指向英文页。
  `site/dist/index.html` 由 `site/scripts/prerender.mjs` 在内容页预渲染后用英文首页写入，
  不得在 `site/index.html` 共用模板中加入跳转或 canonical。`dist/404.html` 保留原始 SPA
  外壳并带 `noindex,follow`，重复预渲染也从它读取外壳。
- **规范网址唯一**：带尾斜杠、`.html` 或 `/index.html` 的别名渲染同一页面，canonical 指向
  无扩展名的规范网址。未知路径不得重定向，必须显示 404，并且不输出 canonical 与 hreflang。
- **全站能经普通链接到达**：中英文首页标题不同，每页页脚链接另一语言的同一页。
  关闭 JavaScript 也要能从 `/` 到达 sitemap 中的每一个网址。
- **检查实际产物，不能只检查源码**：官网发布前必须在 `site` 目录运行 `npm run build`。
  其中 `prerender.mjs` 用浏览器验证网址别名和错误页；`scripts/check-seo.mjs` 检查 404 无跳转
  且带 noindex，`/` 与 `/en` 正文一致，sitemap 每条网址的两份 HTML 都有 `<main>`、`<h1>`、
  正确的 canonical、语言替代链接和 `lang`，不含跳转或 noindex，标题与描述不重复，
  并且都能从 `/` 沿 HTML 链接到达。不能为通过构建而删除检查或把错误降成警告。
- **部署后核对线上**：`deploy-site.yml` 部署后运行 `site/scripts/check-live-seo.mjs`，
  在本地对应 `cd site` 后的 `npm run check:seo:live`。它用相同判据检查线上首个 HTTP 响应、
  真实 404 和 `X-Robots-Tag`。
- **路由改动同步三处**：应用路由、sitemap 清单、预渲染清单保持一致。sitemap 只列规范网址，
  不列 `/`，也不写 `lastmod`。详细文件位置与流程统一维护在 `site/README.md` 的 SEO 章节。
- **按报告的精确网址排查**：线上单独检查 `/`、`/zh`、`/en` 及报告中的具体网址，核对
  HTTP 状态、原始 HTML 正文、跳转、canonical、robots meta/响应头和 sitemap。
  仅返回 200 不代表可收录，不得把所有排除报告直接归因为 Google 数据滞后。
- **区分完成状态**：本地构建通过、已部署、线上复核通过、Google 已收录是四个不同状态。
  发布后用 Search Console「测试实际网址」核对 `/zh` 与 `/en` 再请求收录；`/` 是 `/en` 的
  别名，不必单独请求收录。不得承诺收录时间，也不得把「验证已开始」或代码修复描述为
  「Google 已恢复收录」。

## ⚠️ 构建/部署硬规则（踩过坑，务必遵守）

**出包一律走 `npm run release:build`，别直接 `npm run tauri build`。**

```bash
npm run release:build                    # 出包 + 自动跑三道产物门（交付走这条）
npm run release:build -- --no-bundle     # 只出 exe（快速验证；无 bundle 故不签名）
```

🔴 **理由是一次真实失败（2026-08-31，v0.1.44）**：`npm run tauri build` 打完两个 bundle 的
完整路径、看起来一切正常，**最后一行**才报
`A public key has been found, but no private key`。没有 `.sig` 的包装得上、跑得起来，
但 updater **会拒收**它 —— 用户点「检查更新」永远收不到。失效方向最坏：构建看起来是成功的，
那次就被当成「有个警告但包是好的」。
<br>成因：签名私钥在 `~/.tauri/synaroute.key`（`tauri signer generate` 的默认落点），
而 **tauri 不会自动读它** —— 那只是生成时的输出位置，不是约定的读取位置，必须显式经
`TAURI_SIGNING_PRIVATE_KEY` 传进去。CI 一直是对的（`release.yml` 从 GitHub secrets 注入），
**只有本机手工出包这条路缺**。
<br>[`scripts/build-release.mjs`](scripts/build-release.mjs) 把这件事收成两条纪律：
① 拿不到私钥就**在构建开始之前**退出并说清去哪拿（而不是等 45 秒后最后一步失败）；
② 构建成功后自动跑 embedded / signature / audit 三道产物门 —— 「签没签成」不再依赖有人
去读日志最后一行。另设 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""`：本仓那把钥无口令
（rsign 的 `encrypted secret key` 只是格式标签），不设它 tauri 会交互式索要、在非 tty 下挂住。
<br>🔴 **别 `cat` / `head` 那个私钥文件**：它是**整份 base64 挤在一行**，`head -1` 会打出
整个私钥（本轮实际踩过一次）。要看格式用 `wc -c` / `file`。判据与取证一律传**路径**，
脚本只打印来源、不 echo 值。
<br>**现役钥 `7A46ECB8087DE26F`**，与 `tauri.conf.json` 的 `pubkey` 逐字节配对（已核对）。
未泄露就不要换 —— 换一次就甩掉一批收不到更新的老用户；台账在
[`secrets/README.md`](secrets/README.md)。

**裸 `cargo build --release` 一律禁止**：它不嵌入前端资源，产出的 exe 运行时去连
`localhost:1420`（devUrl），生产环境无 dev server → `ERR_CONNECTION_REFUSED`，界面打不开。
判据是 `dist/assets/` 的 chunk 名要能在产物 exe 里搜到（> 0），裸 cargo build 产物该值为 0
—— 已由 `check:embedded` 机械化。

### 🔴 发布物**绝不能**含本地数据与密钥（每次发版必查）

运行数据在 `%APPDATA%\SynaRoute\{config.json, secrets.enc}`，日志在 exe 同级 `logs\`。它们**任一进包**的后果：

- `config.json` 带全部 Key 的地址/映射/余额配置；`secrets.enc` 是密钥库 → 等于**把开发者自己的付费 API Key 发给每个用户**，而且 `secrets.enc` 由 DPAPI 绑账户、到了用户机器解不开，还会顶掉他自己的密钥库；
- `logs\` 里有请求快照（开了日志开关时含对话正文）；
- `~/.tauri/synaroute.key`（更新签名私钥，**无口令保护**）泄露 → 任何人都能签出「验签通过」的伪造更新，而已发布客户端里嵌着公钥、**换钥等于所有老用户自动更新失效**。

**判据是机械检查，不是「我记得没加」**：

```bash
npm run audit:release
```

它查五项：① `git ls-files` 不含运行数据/明文密钥；② **仓库内容里没有私钥材料或签名口令**
（按解码后的内容特征判，见上一节 `no-secrets-in-tracked-files` —— 2026-08-14 的真实泄露就是
从「按文件名判」那个缝里过去的）；③ `bundle.resources`/`externalBin` 无仓库外引用；
④ `dist/` 无数据文件、无密钥内容、无演示数据集（生产必须走 `mockData.prod.ts` 空桩）；
⑤ **当次版本**的产物二进制里搜不到私钥/真实密钥/密钥库内容。

两个已踩过的判据坑（脚本注释里也记着）：**别用 i18n 占位文案当演示数据的判据**（`厂商1（官方直连）` 是输入框灰字提示，每个包都有，会对干净的包报假警）；**别查开发机用户名**（Rust 把 `.cargo/registry` 源码路径嵌进二进制供 panic 用，每个 Rust 程序都有，不含用户数据）。签名密钥只经 `TAURI_SIGNING_PRIVATE_KEY` 环境变量传入，永不落仓库。

完整流程、验证判据、部署步骤见 [docs/04-构建部署指南.md](docs/04-构建部署指南.md)。

## ⚠️ MSIX AppData 虚拟化陷阱（本项目最大惨案，务必先读）

**Claude 桌面应用是 MSIX 打包**（包家族 `Claude_pzs8sxrjxfjjc`）。Windows 对包内进程做 AppData 虚拟化：**Claude Code 及其派生的一切子进程**（Bash/powershell/node/它启动的 SynaRoute）读写 `%APPDATA%\SynaRoute\*` 时，被透明重定向到 `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\SynaRoute\*` 的**包内私有副本**。用户双击 exe 无包身份，读写**真实文件**。→ 两个平行宇宙（曾致「用户 UI 4 条 Key vs Claude 处处验证 6 条」多日排查惨案）。

由此的铁律：
1. **诊断/修改用户真实 `%APPDATA%` 数据必须逃逸包身份**：`schtasks /Create ... /TR "F:\...\x.bat"` + `/Run`（计划任务服务启动无包身份）；bat 与产物放非 AppData 盘（F:\、E:\ 不被虚拟化）。Git Bash 下 schtasks 需 `MSYS_NO_PATHCONV=1`（用完 unset，否则破坏 `taskkill //F`）。
2. **交付验证必须让用户亲自双击启动**，用共享的 exe 同级 `logs\`（非虚拟化）里的「启动自检」行核对（该日志记录每实例实际配置路径/keys 数/用户/exe，正为此设，勿删）。Claude 自己启动的实例活在虚拟宇宙，其表现不代表用户。
3. 症状特征（复发速查）：同一 exe 用户开与 Claude 开数据不同；Claude 探针全对但用户仍旧；`%APPDATA%` 目录清单在 Claude 视角与计划任务视角不同。
4. 不要删包容器里的虚拟副本（可能留 tombstone 遮蔽真实文件）。

## 🚦 质量门（2026-08-23 新增，借鉴 OmniRoute）

`npm run gates` —— 每次改动都该跑，CI 也跑（`.github/workflows/gates.yml`）。分**两类**，
别混（这个分类本身是从 OmniRoute 抄的：policy gate 与 ratchet 的治理方式完全不同）：

| 类 | 命令 | 语义 |
|---|---|---|
| **策略门** | `npm run check:forbidden` | 判据必须为 **0**，**只能修，不能冻结** |
| **棘轮** | `npm run ratchet` | 现状不理想但可接受，只要求**不变坏** |
| **棘轮防作弊** | `npm run ratchet:verify` | 基线只准往好的方向动；抬高必须附理由 |

### 策略门现有六条

> 第六条 `data-dir-env-name-must-match` 的来由与踩坑记在本文档
> 「产物门」一节里 `SYNAROUTE_DATA_DIR` 那条下面，不在这里重复。

- `no-hardcoded-local-paths` —— 把「禁止硬编码本机路径」这条既有铁律变成机械判据。
  **只查生产段的非注释行**（`.rs` 排除尾部 `#[cfg(test)] mod tests`）。第一版裸 grep
  `C:\Users` 把 11 处**文档示例与测试夹具**全报成违规 —— 同 CLAUDE.md 里
  「别用 i18n 占位文案当演示数据判据」那个教训。
- `invoke-command-must-exist` —— 前端调的每个命令名必须在 Rust 侧有 `#[tauri::command]`。
  拼错**没有编译错误**，只在用户点到那个按钮时炸。
  ⚠️ 第一版查 `invoke("...")`，**实测命中 0 处** —— 本仓真实形态是 bridge.ts 的
  `call<T>("cmd", …)`（73 处）。故脚本现在对「解析到 0 个」**主动判失败**，
  不让一个恒绿的门悄悄空转。
- `no-secrets-in-tracked-files`（2026-08-23 新增）—— 仓库里不许有私钥材料或签名凭据口令。
  实现在 [`scripts/lib/secret-scan.mjs`](scripts/lib/secret-scan.mjs)，单独跑
  `npm run check:secrets`，`audit:release` 也调它做发版前第二道。
  <br>🔴 **它补的是一次真实泄露**：2026-08-14 的 `29b9257` 把更新签名私钥
  （`DE14C6EC68286277`）连同解密口令一起写进 `GITHUB_SECRETS_SETUP.md` 正文，
  推上**公开**仓库，08-23 才发现。那把钥恰好 08-16 被换掉，故只有 **v0.1.23**
  那批客户端嵌着它 —— 是运气，不是防线。而 v0.1.23 用户处境最坏：正版更新收不到
  （0.1.26+ 用新钥签），伪造更新收得到。
  <br>🔴 **教训是「判据存在 ≠ 判对了维度」**：当时 `audit:release` 已经在跑，它按
  **文件名**判（`\.key$|\.pem$`）；而且**即使改成内容 grep `untrusted comment: rsign…`
  也照样抓不到** —— `TAURI_SIGNING_PRIVATE_KEY` 的形态是「整份密钥文件再 base64 一层」，
  那句注释在文件里根本不以明文出现。故本判据的核心是**先解 base64 再匹配**（解两层）。
  <br>另两条判据：签名凭据标签（`TAURI_SIGNING_PRIVATE_KEY_PASSWORD` 等一小类，
  **刻意不泛化成任何 `password`** —— 本应用自己有主口令功能，泛化必然淹没在假警里）
  后面跟的非占位值；以及**拿仓库里出现过的口令去试解仓库里的密文**
  （这次就是这么破的：`secrets/synaroute.key.gpg` 的 GPG 口令写在另一个 tracked 的 `.md` 里，
  「密文可公开」的前提自我作废）。
  <br>**边界写在代码注释里，别忘**：只扫工作区，**不扫 git 历史、不扫 fork**。
  门变绿只代表「没有新增」，已公开的密钥必须当作永久失效处置。
  <br>4 条故障注入均已验证变红：关掉 base64 解码 / `B64_MIN_RUN` 60→8 /
  去掉口令的前向窗口 / 去掉「围栏外只接受不含冒号的裸值行」那道假警防线。
  ⚠️ 其中一条第一次注入时**仍绿**：原先写成「run 下限 60 + 前缀下限 200」两个常量，
  把 200 改成 8 被 60 那道先挡住了 —— 那个 200 既是死数又制造了 60~199 的盲区。
  已收成单个 `B64_MIN_RUN`。**教训同 `db_copy_path` 那条：注入不变红时先怀疑判据本身重复或没压到边界。**
  <br>📌 **换钥必读**：钥匙台账（三把钥、两次换钥、各覆盖哪些版本）在
  [`secrets/README.md`](secrets/README.md)。原先那份只记了一次换钥，**漏记的正好是泄露的那把**，
  导致排查时误判成「泄露的是现役钥」。换钥必须同步更新那张表。
  现役 `7A46ECB8087DE26F` 未泄露 —— **未泄露就不要换**，换一次就再甩掉一批收不到更新的用户。
- `version-must-be-consistent`（2026-08-27 新增）—— 版本号必须处处一致。
  <br>🔴 **本条修的是上面那句「三处版本号一致」本身就是错的**：实际有**四个**文件、
  **五处**字段带版本号，而第四个（`package-lock.json` 的 `.version` 与
  `.packages[""].version`）没人管 —— 实测它停在 **0.1.33**，其余三处已是 0.1.39，
  落后 6 个版本、零告警。危害不在构建（Tauri 不读 lock 的 version，
  `npm ci` 也只对账依赖、不看顶层版本），而在**取证**：排查「应用到底报了哪个版本」时
  仓库里同时存在两个答案，却没有东西指出哪个权威。这一轮就是这么多花了一趟。
  <br>**为什么 `tauri.conf.json` 与 `Cargo.toml` 必须一并查**：它们是**两个不同的版本来源**。
  `package_info().version`（`get_app_version` / `check_for_updates` / 诊断导出）取自
  `tauri.conf.json` 的 `version`（tauri-codegen `context.rs:273`，该字段缺失时才回落
  `CARGO_PKG_VERSION`），Windows VERSIONINFO 的 FileVersion 取自**同一字段**
  （tauri-build `lib.rs:632`）；而 `x-synaroute-version` 响应头取自 `CARGO_PKG_VERSION`
  即 `Cargo.toml`。两者一旦漂移，exe 属性页与响应头会给出两个版本且**不报错**。
  <br>**刻意不查 `Cargo.lock`**：cargo 每次构建自己会对齐它，收进来只会让
  「刚 bump 完还没构建」这个正常中间态变红，是纯摩擦。
  <br>同规则 2/3 的教训，**解析到少于 5 处就主动判失败** —— 文件改名或字段挪走会让
  「全部一致」静默退化成「一个都没查」。三条注入均验证变红：lock 退回 0.1.33 /
  `tauri.conf.json` 与 `Cargo.toml` 互不一致 / 删掉 `packages[""]` 让字段数掉到 4。
  <br>修 lock 用 `npm install --package-lock-only`，别手改。
- `updater-must-read-system-proxy`（2026-08-27 新增）—— 应用内更新必须保留读 Windows
  系统代理的能力。
  <br>🔴 **这个能力此前是「偶然」得来的，而一旦失去是静默的**：`reqwest` **无条件**调
  `hyper-util` 的 `Matcher::from_system()`（`reqwest-0.13.4/src/proxy.rs:517`，无 feature 门控），
  而真正读注册表 `ProxyEnable`/`ProxyServer` 那段被 `hyper-util` 的
  `client-proxy-system` feature 门控（`matcher.rs:245` 与 `:663`）。
  本仓从未显式要求过那个 feature —— 是 `Cargo.toml` 写了
  `hyper-util = { features = ["full"] }` 恰好把它带进来的。
  谁为瘦身收窄 `full`，**双击启动**的实例就再也读不到系统代理
  （它不继承任何 shell 的 `HTTP_PROXY`）→ 国内用户「检查更新」全部超时，
  而编译、测试、其余门**都不报错**。
  <br>判据两条：① `Cargo.toml` 的 hyper-util 含 `full` 或显式含 `client-proxy-system`；
  ② `Cargo.lock` 里 hyper-util **只有一个版本** —— feature 是按包并集的，
  出现第二个版本时第一条会「绿着但能力已失」，这是本判据唯一的盲区，故一并钉住。
  两条都做过故障注入（收窄 features / 伪造第二个版本）。
  <br>⚠️ **注入手法上又踩了同一个坑**：伪造第二个版本那次「注入后仍绿」，
  第一反应该是怀疑注入本身 —— `Cargo.lock` 是 **CRLF**，而我的注入脚本用 LF 搜索串，
  `String.replace` 静默没匹配、压根没改到文件。判据自己用的是 `\r?\n`，是对的。
  同 CLAUDE.md 里 `db_copy_path` 与 `sed 多行模式` 那两条：**注入不变红时先怀疑注入没生效**。

### 顺带修掉的一处判据漂移（2026-08-27）

`check-forbidden.mjs` 与 `check-ratchet.mjs` 各自写了一份「测试段起始行」判据，
且**已经漂移**：ratchet 那份认 `pub(crate) mod tests`（注释里记着代价：
第一版收窄导致 service.rs 从 1608 报到 2478），而 forbidden 那份是收窄版。
<br>在 forbidden 里那个盲区的失效方向是**隐蔽的**：测试段被当成生产段去扫，
于是测试夹具里的假路径会被 `no-hardcoded-local-paths` 报成违规 ——
正是该文件注释开头记的第一个判据坑。当时没报，只是因为那些夹具里恰好没有 `C:\Users`。
<br>已抽到 [`scripts/lib/rust-source.mjs`](scripts/lib/rust-source.mjs) 做单一事实来源。
**别直接 `import` 另一个门脚本**：`check-ratchet.mjs` 一被导入就跑完整棘轮并打印，
于是策略门的输出里混进棘轮的输出、检查还跑了两遍（第一版就是这样，已改为纯模块）。

### 棘轮：为什么只数「生产段」

Rust 测试是**同文件内联**的。若按整文件行数冻结，「补一条回归测试」就会被门挡住 ——
那会让质量门变成质量的敌人，而本仓的核心纪律恰恰是每个缺陷都留一条回归测试。
故 `.rs` 只数尾部 `#[cfg(test)] mod tests` 之前的行。判据有对应注入验证：
只在测试段加 50 行必须**仍绿**。

当前基线在 `config/quality/ratchet.json`：**16 个**冻结文件、新文件上限 900 行、
1 项计数（`bare_persist_calls: 3`，对上 docs/14 勘误里那条）。
🔴 **本文档此前写「17 个」，那是错的** —— `frozen` 一直是 16 条（`git show HEAD` 核对过），
而门自己每次都打印真实条数。**判据自己会报数时，别在文档里另抄一份。**

### 🔴 想抬高一个上限时的规矩

在 `ratchet.json` 里加：

```json
"raises": { "<同名 key>": { "from": 旧值, "to": 新值, "why": "为什么必须抬高（≥20 字）", "when": "YYYY-MM-DD" } }
```

否则 `ratchet:verify` 拦住。这条约束不是洁癖，是 OmniRoute 用一整节文档
（issue #8584）记下来的实测代价：**抬高**上限是十秒钟的 JSON 编辑、是解红最快的路；
**降低**要有人主动跑 `--update`。结果他们 18 个已冻结文件早就远低于上限
（最夸张一条 19 行代码背着 2523 的上限，132×）、复杂度上限从 1794 走到 2169 只降过一次、
「下个周期收紧」写了 31 次兑现 1 次。他们的结论原样抄下来：
**能抬高上限的机器人比没有机器人更糟。**

`ratchet:verify` 拦的六类动作（各有注入验证）：抬高冻结值 / 抬高新文件上限 /
抬高计数 / **删掉整条计数判据**（悄悄废规则比抬高更严重）/ 理由太短 /
理由的 `to` 与实际新值对不上。

### 产物门（只在 release 流程跑）

`npm run release:build` 会把前三道**自动跑完**，不必手敲；单独跑用于排查。

| 命令 | 判据 |
|---|---|
| `npm run check:embedded` | `dist/assets/` 的 chunk 名能在产物二进制里搜到（> 0）。裸 `cargo build` 该值为 0 → 装上去界面一片空白。**双向验过**：旧 exe 0/7 报红、`tauri build` 后 7/7 绿 |
| `npm run check:signature` | **每个可更新产物都签过、且签的是对的那把钥**（2026-08-31 新增，见下） |
| `npm run audit:release` | 既有的外泄审计（运行数据/密钥/演示数据不得进包） |
| `npm run smoke:installer` | **真装真启动**：静默装 NSIS 包 → 启动 exe → 等它自己写出「启动自检」那行 → 收尾 |

🔴 **`check:signature` 是真验签，不是「看 `.sig` 在不在」**
（[`scripts/check-signature.mjs`](scripts/check-signature.mjs)，五条判据各做过注入）：
updater 已启用且有 pubkey → 每个当次版本的产物旁边有 `.sig` →
**`.sig` 的 keyid == 客户端内嵌 pubkey 的 keyid** → 签名对产物内容**数学上有效**
（minisign prehashed：BLAKE2b-512 → Ed25519，用 node 的 `crypto.verify` 实现）→
`trusted comment` 里的 `file:` 名与产物名一致，且 global signature 也验（防 comment 被改）。
<br>**第三条是最要紧的**：换钥而没同步 `tauri.conf.json` 的表现是「包签过了、别的门都绿、
**所有老用户验签失败**」，而那批用户从此收不到任何更新 —— 本仓 2026-08-16 换过一次钥，
只查「文件存在」的门对这种错法完全无效。
<br>**只覆盖 Windows 的 updater target**（`.msi` / `-setup.exe`）：macOS 是 `.app.tar.gz`、
Linux 是 `.AppImage`，而 `.dmg` / `.deb` / `.rpm` **不签名**（列进去会误报），
那两种形态本机无法验证。故 CI 里只在 Windows job 跑 —— 而它真正守的「secret 配没配、
配的是不是现役钥」三平台共用同一个环境变量，Windows 绿就已经证明了。
<br>三条注入均已验证变红：改 pubkey 的 keyid 一位 → 报「所有已发布客户端都会验签失败」；
改签名段一位 → 报「产物与签名不匹配」；移走 `.sig` → 报「updater 会拒收」。
<br>⚠️ 判据**只查当次版本**（按 `package.json` 的 version 过滤）：`bundle/` 不会自动清理，
上一版的产物一直躺在那里（实测 v0.1.43 的两个还在），算进来会让门永远红在与本次发版
无关的事上。同 `audit:release` 的口径。**解析到 0 个产物时主动判失败**（恒绿的门更糟）。

`smoke:installer` 补的是 CLAUDE.md 里挂了很久的那句「**仍未验证：NSIS 安装器能否装成**」——
也就是说交付给用户的那个包**从未被任何流程执行过**。OmniRoute 的
`check-pack-boot.mjs` 是为一模一样的事故建的（连续三个版本发出开机就崩的包，
根因是「结构检查验的是列表，不是运行时」）。

启动判据刻意用**产物自己写的那行日志**（exe 同级 `logs\`，非虚拟化），
而不是看窗口或退出码 —— 与 OmniRoute 轮询 `/api/monitoring/health` 是同一手法：
等产物自己说话。

⚠️ **本地跑 `smoke:installer` 需要 `--yes-install-on-this-machine`**：静默安装会写
`HKCU\…\Uninstall\SynaRoute` 并可能关掉你正在用的实例，于是可能顶掉你自己那份安装的
卸载入口。CI 上无此顾虑（一次性环境），故 CI 里不需要这个参数。

🟡 **`smoke:installer` 本机可跑了（2026-08-27），但需要你先退出正在跑的实例** ——
数据目录隔离已实现（下面那条原「待办」已做完），**但实测发现第二道障碍**：
产品用了 `tauri-plugin-single-instance`，已有实例在跑时冒烟实例**启动即退出**、
连自检行都不写（实测只留下一个 0 字节的 jsonl）。
不拦的话本门表现为「等 boot 超时」，而那个错误长得跟「产物坏了、起不来」一模一样，
会把人送去查安装包 —— 故脚本加了 `assertNoRunningInstance()`，在**安装之前**就判定并说清楚
（装完再发现起不来，注册表项已经写下去了）。

下面这段是隔离做出来之前的历史记录，保留因为那两条实测判据仍然有效：

🔴 **`smoke:installer` 曾只能在 CI 跑，本机一律红** —— 这是 2026-08-23 第一次真跑时
发现的：那条自检行报 `配置=%APPDATA%\SynaRoute\config.json · keys=13`，
**冒烟实例读的是用户真实配置**。而真实配置里 `proxyRunningCategories` 非空，
于是它开机会自动启动代理并顺带写工具配置（起=写、停=还原）。
那次没造成损害纯属运气：脚本一看到自检行就收尾，早于代理自启动写完
（已核对 `claude_desktop_config.json` mtime 仍是一个多月前、无 `.synaroute-created`、
config.json 13 keys 完好）。慢一点、或那条分类是 claude-cli，就会把
`~/.claude/settings.json` 改写成指向一个随后被 kill 的临时实例的端口，
而「起了没还原」这种状态**不自愈**。第二重问题：与用户自己那份实例抢同一个代理端口。

已加一条**可证伪的硬判据**：自检行的 `keys=` 必须为 0，否则整个门红（一个静默失去
隔离的门比一个红的门糟得多）。故本机跑到那一步必然红 —— 但**前两步是真过了的**，
「装得上、起得来」这个结论成立，红的只是隔离这一项。

<br>❌ **已证伪的修法，别再试**：给子进程传 `env: { APPDATA: <临时目录> }`。
`dirs::data_dir()`（`store.rs` 解析配置路径用的）在 Windows 上走
`SHGetKnownFolderPath(FOLDERID_RoamingAppData)` 这个已知文件夹 API，**不读 `APPDATA`
环境变量**，改了照样 `keys=13`。

<br>✅ **已做完（2026-08-27）**：生产侧的 `SYNAROUTE_DATA_DIR` 覆盖在
[`src-tauri/src/data_dir.rs`](src-tauri/src/data_dir.rs)（同 OmniRoute 的 `DATA_DIR`，
它的 `check-pack-boot.mjs` 注释写着 "DATA_DIR isolated"）。
挂载用 `#[path]` 挂在 `store.rs` 下 —— 因为 `store.rs` 与 `lib.rs` 棘轮余量都是 0，
而目录化是 docs/15 P2-7 刻意未做的大 diff。**零棘轮抬高**：`app_data_dir()` 自己返回
`AppResult` 并把 `SynaRoute` 子目录拼好，于是 `Store::init` 里那三行收成一行，
正好抵掉模块声明的两行。
<br>**实测验证**（不装包、直接跑产物 exe）：日志报
`配置文件不存在,使用默认空配置: "…\Temp\sr-iso-1274\config.json"`，
隔离目录里生成了 config.json，而真实 `%APPDATA%\SynaRoute\config.json`
mtime 与 keys 数（14）**均未变**。
<br>**空串必须视为未设置**：CI 里 `env: { SYNAROUTE_DATA_DIR: "" }` 是常见写法，
当成有效值会把配置写到**进程当前工作目录**的相对路径 —— 比读到真实配置更糟
（产物目录里凭空多出一份密钥库，没人会想到去那里找）。有注入验证。
<br>**变量名是跨语言契约**，已加第 6 条策略门 `data-dir-env-name-must-match`：
Rust 侧 `ENV_OVERRIDE` 与 `smoke-installer.mjs` 里 spawn 传的名字必须一致。
分叉的失效方向是**门变绿** —— 传一个产品不认的变量，产品就按老路径读真实配置。
<br>⚠️ 那条门的第一版**报了假警**：它对脚本全文 grep `env: { APPDATA:`，
命中的是脚本自己那段「❌ 已证伪的修法」**注释**。与本文件顶部记的第一个判据坑同类，
已改为先剥注释（复用 `inspectableLines`）。**判据说「代码里别这么写」，就只能看代码。**
<br>⚠️ **注入验证踩了个新坑**：恢复注入时用了 `cp -p`（保留 mtime），
于是 cargo 认为源码未变、**沿用了注入版的编译产物**，全量跑出现一条假红。
`cp -p` 对 `tauri.conf.json` 那类「不想触发重建」的文件是对的，
对参与编译的 `.rs` 文件恰恰是错的 —— 恢复后要 `touch` 一下。

## 其他硬规则

- 改配置/二进制前必先备份（带日期后缀，可回滚）。
- 禁止把本机路径硬编码进代码；路径一律动态解析（面向通用用户）。**已有机械判据**，见上一节。
- 运行数据：`%APPDATA%\SynaRoute\{config.json, secrets.enc}`。

## 文档

- **[docs/19-开发文档.md](docs/19-开发文档.md) ← 全景：代码现在是什么样**
  （模块清单 / FR·NFR 逐条实现状态 / 四条「界面撒谎」/ 未做的事按可发布性分级 /
  质量门 / 发版验收判据 / 缺陷分类法）。**本文件答「为什么是这样、踩过什么坑」，
  它答「现在是什么样」** —— 两者互补，接手时都要读。
  <br>🔴 **勘误（2026-08-27）**：这里原先写「它记着两条明确未达标的 NFR：单文件 ≤900 行、
  单日日志 ≤100MB」—— **那两条 NFR 不存在**，docs/01 里 NFR-006 是「密钥加密与脱敏」、
  NFR-012 是「上手成本 5 分钟」，而 900/100MB 在 docs/01 与 docs/02 里都搜不到。
  更糟的是这构成**循环引用**：本行说「docs/19 记着」，docs/19 说「需求文档要求」，
  而需求文档里那条是别的内容。docs/19 §5 已按原文重建（**16 条**不是 12 条）。
  <br>两条的真实性质：900 行是 `ratchet.json` 的 `newFileCapLines`（**只管新文件、已在执行**，
  规则自洽，不存在「文档写 900、代码 3137」那种不一致）；100MB 没有出处，
  但**它指向的风险是真的**（当时全仓无任何按体积限日志的代码）——
  ✅ **已实现并发布**（v0.1.42）：`log_rotate.rs` 两级上限，见本文档「日志体积上限」那条。
  定的值是 256 MB/天，不是那个凭空的 100MB。
  <br>顺带更正：生产段超 900 行的是 **16 个**文件（旧版只数了 Rust，漏掉前端那几个），
  与 `ratchet.json` 的 `frozen` 条目数一致 —— 这个数字**由门自己打印**，
  2026-08-30 复核时发现文档里抄的「17」两处都是错的。
- [docs/01-需求规格说明书.md](docs/01-需求规格说明书.md)
  <br>⚠️ 每条只有一两句话、**没有验收判据**，故「FR-001~027 逐条核过」只说明功能点存在，
  不说明功能做对了 —— 本轮修的每个缺陷都不在那 27 条里。见 docs/19 §4 末。
- [docs/02-技术架构设计文档.md](docs/02-技术架构设计文档.md)
- [docs/03-UIUX设计文档.md](docs/03-UIUX设计文档.md)
- [docs/04-构建部署指南.md](docs/04-构建部署指南.md) ← 构建部署坑点与流程
- [docs/11-MSIX虚拟化踩坑复盘.md](docs/11-MSIX虚拟化踩坑复盘.md) ← 平行宇宙惨案完整复盘与逃逸手段
- [docs/12-CLI用户手册.md](docs/12-CLI用户手册.md) ← 面向试用用户的 Claude Code CLI 接入手册
- [docs/14-交接与待办清单.md](docs/14-交接与待办清单.md) ← **换机接手必读**：P0 待修缺陷 / 待办分级 / 审查边界 / 判据取证方法
  <br>🔴 **待办看第二十一节**（2026-08-27 落盘）：B~E 四层，**每条带精确代码坐标**
  （现状在哪几行、挂点在哪、已知的坑）。docs/19 §7 已改为只指向它 ——
  两处各写一份必然漂移，本仓吃过一次（两个门脚本各写一份「测试段起始行」判据并已分叉）。
  <br>§21.0 记着落这份清单时**修出的三处文档错误**，动手前先读那段。
- [docs/15-架构评审报告.md](docs/15-架构评审报告.md) ← **2026-08-03 全量架构评审**：20 条问题分级 + 优化方案 +
  效率/易用性清单 + 三批路线图 + **「不建议改动」清单（防重复劳动，动手前先查）**。
  第一批 9 项已实施（连接池/req_log 守卫/免克隆/并发丢计数/前端 selector），第二三批待办
