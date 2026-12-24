# Connecting each client

Every client has its own keys, models, logs and local port. Changing a key for Codex doesn't touch Claude CLI, and stopping Pi doesn't affect Grok.

There are two ways a client gets connected:

- **Claude CLI, Codex and Claude Desktop**: pressing Start writes the client's config for you, and Stop puts it back.
- **The other eight**: Start only opens the local port. You see what would be written, and the file changes only after you press Apply to client.

| Client | Default port | How it connects |
| --- | --- | --- |
| Claude CLI | 47100 | Written on Start |
| Codex | 47101 | Written on Start |
| Claude Desktop | 47102 | Written on Start |
| OpenCode | 47103 | After you confirm |
| Grok Build | 47104 | After you confirm |
| Hermes Agent | 47105 | After you confirm |
| Pi | 47106 | After you confirm |
| MiniMax Code | 47107 | After you confirm |
| OpenClaw | 47108 | After you confirm |
| Oh My Pi | 47109 | After you confirm |
| Kimi Code | 47110 | After you confirm |

If a port is taken, SynaRoute uses the next free one. Go by the number shown on the page.

## Claude CLI

See [Setting up Claude CLI](/en/docs/cli).

## Codex

1. Choose Codex on the left, add a key and give it models.
2. Press Start.
3. Quit Codex completely and open it again. Its model menu now lists your models.

Start changes these files, after backing them up:

| File | What changes |
| --- | --- |
| `~/.codex/config.toml` | Adds a `synaroute` provider that points at your computer, and selects it |
| `~/.codex/synaroute-model-catalog.json` | The contents of the model menu. SynaRoute creates this file and deletes it on restore |
| `~/.codex/auth.json` | Left alone if it already has a working API key. Otherwise replaced with a placeholder, with the original kept as a backup |
| The provider label in past sessions | So older conversations go through SynaRoute too. Only the label changes, never the conversation |

> **If you signed in to Codex with a ChatGPT account**: while SynaRoute is connected, `auth.json` holds a placeholder. Stop puts your sign-in back. Don't delete the `.synaroute.bak` files next to it.

If you'd rather leave past sessions alone, open Sessions, go to the Codex tab and turn off Sync past sessions when applying. Those conversations then keep using their original upstream.

Codex reads the model menu only when it starts, so reopen it after adding a key or changing models.

## Claude Desktop

1. Choose Claude Desktop on the left, add a key and give it models.
2. Press Start.
3. Quit Claude completely from the tray and open it again.

Claude Desktop only accepts certain model names. If yours aren't among them, the key editor tells you, and Add mappings gives each one a name it accepts. The menu still shows the real model name.

Start changes `claude_desktop_config.json` in both the `Claude` and `Claude-3p` folders and adds a gateway profile in `Claude-3p/configLibrary/`. On Windows they are in `%LOCALAPPDATA%`, on macOS in `~/Library/Application Support`. Stop puts everything back.

## The other eight clients

The steps are the same for all of them:

1. Choose the client on the left, then add and enable a key that has a model.
2. Press Start.
3. Scroll to the client configuration. It shows the target file, the fields that will change and the text to be added.
4. Press Apply to client. To merge it yourself, press Copy fragment and add just those entries; don't replace your whole file.
5. Reopen the client, pick a model, send a message and check in Logs that the request went through SynaRoute.

After changing the port or the models, come back here, look at the preview and apply it again.

Where they differ:

| Client | Config file | How to pick the model |
| --- | --- | --- |
| OpenCode | `~/.config/opencode/opencode.json` or `.jsonc` | `/models`. For a new 1.x setup, first set Config format to Use 1.x |
| Grok Build | `~/.grok/config.toml` | Applying makes it the default model. Restart Grok |
| Hermes Agent | `~/.hermes/config.yaml`, on Windows `%LOCALAPPDATA%\hermes\config.yaml` | `/model` |
| Pi | `~/.pi/agent/models.json` | `/model` |
| MiniMax Code | `~/.minimax/config.yaml` | Choose synaroute in the model picker |
| OpenClaw | `~/.openclaw/openclaw.json` | Choose `synaroute/model-name`. If you use a model allowlist, add it there yourself |
| Oh My Pi | `~/.omp/agent/models.yml`, or `models.yaml` if you already have one | Reopen it and choose from the model list |
| Kimi Code | `~/.kimi-code/config.toml` | `/model`. If you had no default model, one is chosen for you |

If you moved a client's config folder with an environment variable (`HERMES_HOME`, `PI_CODING_AGENT_DIR`, `MINIMAX_DATA_DIR`, `MAVIS_DATA_DIR`, `KIMI_CODE_HOME`), SynaRoute follows it. The page shows the actual path.

Grok Build and Kimi Code need to know a model's context length. If the key doesn't say, 8192 tokens is written, which is low. Enter the real number in the key.

### Stop and revert are different

- **Stop** closes the port. The client's config still points at it, so the client reports a refused connection.
- **Revert managed changes** takes out what SynaRoute wrote and keeps anything you added or changed later. It works even when the port is closed.

Before the first write, the original file is saved next to it as `<file name>.synaroute-agent-backup.json`. It is a complete copy and **may contain keys for other vendors, so don't share it or commit it to Git**. It is deleted once you revert.

If there is already a provider with the same name but different contents, if the file can't be merged safely, or if another program changed it after you saw the preview, SynaRoute stops and tells you instead of overwriting it.

## Using one key in several clients

When you edit a key, set Credential source to reuse another key. The secret is stored once, while each client keeps its own models, order and logs. Change the source key's secret and every key that reuses it follows at once. You can't delete a source key while something still uses it.

## Sharing on your network

Allow LAN access to proxy, in Settings, only applies to Claude CLI, Codex and Claude Desktop, and other devices need an access token. The other eight clients' ports are always limited to this computer.

## After you quit SynaRoute

- Close the window and SynaRoute stays in the tray; clients keep working.
- Quit from the tray and clients report a refused connection, because their config still points at your computer. Open SynaRoute again and whatever was running resumes.
- Before you uninstall, press Stop for each of the first three clients and Revert managed changes for the others.
