# SynaRoute 无界面路由服务

这是运行实际 SynaRoute 路由引擎的 Linux/amd64 镜像，不是前端演示站或桌面安装包。监听容器端口 8787；Compose 仅发布到宿主机 `127.0.0.1`。HTTP 不加密，勿直接暴露到公网。每个实例只有一个共用的 Key 池（Codex 分类），没有 GUI、MCP、管理 API 或客户端接管。

## 首次配置

1. 在私有部署目录放一份 `compose.yaml`，把 `providers.example.json` 复制为 `providers.json`。每条配置列出厂商 ID、已开通的真实模型 ID、上游密钥文件名。数组从前到后是优先级；模型匹配、协议转换和故障转移由桌面端同一套代理处理。
2. 创建仅自己可访问的 `private/`。用 `openssl rand -hex 32 > private/client_token` 生成客户端令牌，将厂商 API Key 单独写进 `private/provider_key`（各一行）。不要混用两者，不要把真实值填入 JSON、`.env`、镜像或命令行。Linux 上让文件只对容器 UID 65532 可读（例如 `sudo chown 65532:65532 private/{client_token,provider_key}` 并 `sudo chmod 0400 private/{client_token,provider_key}`）。配置 JSON 也必须对该 UID 可读。
3. 在 `.env` 中写入 `SYNAROUTE_IMAGE=ghcr.io/engineemomo/synaroute:sha-<完整提交SHA>`，以实际发布回执为准，也可以用 `ghcr.io/engineemomo/synaroute@sha256:<摘要>` 固定镜像。
4. 在部署目录执行 `docker compose pull && docker compose up -d --wait`。以 `http://127.0.0.1:8787/v1` 为客户端 Base URL，以客户端令牌为 API Key。`GET /healthz` 只检测服务就绪，不调用真实厂商。

新增上游时，在 Compose 的顶层 `secrets` 和服务的 `secrets` 中都声明对应文件，再在 JSON 中用 `secretFile` 引用。密钥文件名只接受字母、数字、下划线和连字符。内置厂商不接受端点覆盖。自定义厂商使用 `"vendor":"custom"`，另填 `baseUrl`（HTTPS，或本容器回环 HTTP）和 `protocol`（`anthropic`、`openai_chat`、`openai_responses`）。容器内 `localhost` 不指向宿主机。云厂商如需部署专属端点或特殊鉴权，须先确认协议兼容。

## 已核对的新增厂商

参考 `farion1231/cc-switch` 固定提交 `e34b91cfcf0a477df48b11492f1160c96b275fb7` 的 `src/config/opencodeProviderPresets.ts`，仅对照平台名称、官方服务端点和协议；未引入赞助链接、OAuth 凭据或第三方代码。

| 厂商 ID | 平台 | OpenAI Chat 兼容 Base URL |
| --- | --- | --- |
| `nvidia` | NVIDIA API Catalog | `https://integrate.api.nvidia.com/v1` |
| `modelscope` | 魔搭 ModelScope | `https://api-inference.modelscope.cn/v1` |
| `xingchenagi` | 星辰 XingChenAGI | `https://api-maas.teleai.com.cn/v1` |
| `moonshot-global` | Moonshot Kimi 国际站 | `https://api.moonshot.ai/v1` |
| `siliconflow-global` | SiliconFlow 国际站 | `https://api.siliconflow.com/v1` |

国内站与国际站作为独立预设，升级不会把原有 Key 改投另一个域名。除星辰外不预填模型，避免假设你的账户有权使用特定模型。

## 更新、回滚与测试

保留旧镜像标签或摘要，然后修改 `.env` 的 `SYNAROUTE_IMAGE`，重新执行 `docker compose pull && docker compose up -d --wait`；恢复旧值并重复此命令即可回滚。配置、密钥由宿主机只读挂载；用量、健康状态和请求日志不跨容器重建保存。更换挂载文件后用 `docker compose up -d --force-recreate --wait` 重新加载。

有离线镜像归档时，先核对发布回执的 SHA-256，再运行 `docker load -i <镜像.tar>`。将 `.env` 的 `SYNAROUTE_IMAGE` 设为 `Loaded image:` 后打印的本地标签，执行 `docker compose up -d --pull never --wait`，不需要连接镜像仓库。

只开放 `GET /v1/models` 和四个 JSON POST 端点：`/v1/chat/completions`、`/v1/responses`、`/v1/messages`、`/v1/messages/count_tokens`。使用 Bearer 或 `x-api-key` 客户端令牌；包括回环请求也须鉴权。客户端请使用回环 Host，不接受任意域名。

从仓库根目录运行 `docker build -t synaroute:local .`，再运行 `node scripts/smoke-container.mjs synaroute:local`。冒烟使用临时配置、模拟上游和随机宿主机端口，不调用真实收费账号。
