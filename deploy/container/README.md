# SynaRoute 无界面路由服务

容器镜像不再自动发布，历史镜像仍可按摘要使用。要更新 SynaRoute 桌面软件，请使用应用内更新或对应平台的安装包。

这是运行实际 SynaRoute 路由引擎的 Linux/amd64 镜像，不是前端演示站或桌面安装包。监听容器端口 8787；Compose 仅发布到宿主机 `127.0.0.1`。HTTP 不加密，勿直接暴露到公网。每个实例只有一个共用的 Key 池（Codex 分类），没有 GUI、MCP、管理 API 或客户端接管。

## 首次配置

1. 在私有部署目录放一份 `compose.yaml`，把 `providers.example.json` 复制为 `providers.json`。每条配置列出厂商 ID、已开通的真实模型 ID、上游密钥文件名。数组从前到后是优先级；模型匹配、协议转换和故障转移由桌面端同一套代理处理。
2. 创建仅自己可访问的 `private/`。用 `openssl rand -hex 32 > private/client_token` 生成客户端令牌，将厂商 API Key 单独写进 `private/provider_key`（各一行）。不要混用两者，不要把真实值填入 JSON、`.env`、镜像或命令行。Linux 上让文件只对容器 UID 65532 可读（例如 `sudo chown 65532:65532 private/{client_token,provider_key}` 并 `sudo chmod 0400 private/{client_token,provider_key}`）。配置 JSON 也必须对该 UID 可读。
3. 在 `.env` 中写入 `SYNAROUTE_IMAGE=ghcr.io/engineemomo/synaroute:sha-<完整提交SHA>`，以实际发布回执为准，也可以用 `ghcr.io/engineemomo/synaroute@sha256:<摘要>` 固定镜像。
4. 在部署目录执行 `docker compose pull && docker compose up -d --wait`。以 `http://127.0.0.1:8787/v1` 为客户端 Base URL，以客户端令牌为 API Key。`GET /healthz` 只检测服务就绪，不调用真实厂商。

新增上游时，在 Compose 的顶层 `secrets` 和服务的 `secrets` 中都声明对应文件，再在 JSON 中用 `secretFile` 引用。密钥文件名只接受字母、数字、下划线和连字符。内置厂商不接受端点覆盖。自定义厂商使用 `"vendor":"custom"`，另填 `baseUrl`（HTTPS，或本容器回环 HTTP）和 `protocol`（`anthropic`、`openai_chat`、`openai_responses`）。容器内 `localhost` 不指向宿主机。云厂商如需部署专属端点或特殊鉴权，须先确认协议兼容。

## 接入 OpenCode 2.x

OpenCode 是调用 SynaRoute 的客户端，不是新的 Key 厂商。将 `providers.example.json` 中的模型占位符换成账户实际可用的模型。路由服务根据 `/v1/models` 使用的同一份模型清单生成 OpenCode 原生配置，不指定默认模型，也不导出任何密钥。参考 cc-switch `deb12b5` 的 OpenCode V1/V2 区分；这里使用 OpenCode 2.x 的 `providers` 格式，用官方 2.5.1 CLI 验收，不适用于 1.x。

在 Compose 部署目录执行（POSIX shell，端口按宿主机实际映射调整）。最后一行只显示 JSON，不写客户端文件：

```sh
export SYNAROUTE_CLIENT_TOKEN="$(docker compose exec -T synaroute cat /run/secrets/client_token)"
printf 'Authorization: Bearer %s\n' "$SYNAROUTE_CLIENT_TOKEN" |
  curl --fail --silent --show-error -H @- http://127.0.0.1:8787/clients/opencode/config
```

在运行 OpenCode 的项目中，新建 `opencode.json` 时可使用整份输出；已有 `opencode.json(c)` 时只合并 `providers.synaroute`，保留其他 provider、默认模型、注释和凭据。如果同名项已用于其他代理，改用未占用的 provider ID。不要把 `private/provider_key` 交给 OpenCode。在同一终端执行：

```sh
opencode models --standalone
opencode run --standalone -m 'synaroute/<上一步列出的模型ID>' '你好'
```

交互模式可运行 `opencode --standalone`，在 `/models` 中选择相应模型。使用独立进程是为了让 OpenCode 读到当前终端的令牌。模型或端口变更后重新导出。停用时撤下这一个 provider 并 `unset SYNAROUTE_CLIENT_TOKEN`，无需修改 Codex 或厂商 Key。

桌面端在侧栏 **OpenCode** 类别管理自己的 Key 和回环监听，并在本页选择 2.x / 1.x 格式、复制或确认写入配置。它不使用 Codex 池。容器仍从容器自身的模型池导出 2.x 配置，要求 `SYNAROUTE_CLIENT_TOKEN`；桌面端的 `synaroute-local` 不能用来访问 Docker。其他桌面客户端见 [Agent 接入说明](../../docs/agent-access.md)。

**升级兼容：** 旧版容器配置里已撤回的厂商 ID 仍按原端点解析，不会切换地区或改写密钥。新配置要接这些上游，请用 `"vendor":"custom"` 自己填 `baseUrl` 和 `protocol`。桌面已有的被引用或自定义过的条目保留为可编辑厂商，未使用且未修改的预设移除。

## 更新、回滚与测试

保留旧镜像标签或摘要，然后修改 `.env` 的 `SYNAROUTE_IMAGE`，重新执行 `docker compose pull && docker compose up -d --wait`；恢复旧值并重复此命令即可回滚。配置、密钥由宿主机只读挂载；用量、健康状态和请求日志不跨容器重建保存。更换挂载文件后用 `docker compose up -d --force-recreate --wait` 重新加载。

有离线镜像归档时，先核对发布回执的 SHA-256，再运行 `docker load -i <镜像.tar>`。将 `.env` 的 `SYNAROUTE_IMAGE` 设为 `Loaded image:` 后打印的本地标签，执行 `docker compose up -d --pull never --wait`，不需要连接镜像仓库。

除就绪探针外，只开放 `GET /v1/models`、`GET /clients/opencode/config` 和四个 JSON POST 端点：`/v1/chat/completions`、`/v1/responses`、`/v1/messages`、`/v1/messages/count_tokens`。使用 Bearer 或 `x-api-key` 客户端令牌；包括回环请求也须鉴权。客户端请使用回环 Host，不接受任意域名。

从仓库根目录运行 `docker build -t synaroute:local .`，再运行 `node scripts/smoke-container.mjs synaroute:local`。冒烟使用临时配置、模拟上游、随机宿主机端口和按摘要固定的官方 OpenCode 容器，不读取本机客户端配置，不调用真实收费账号。
