# Setting up Claude CLI

For Claude Code on the command line (`claude`). Install SynaRoute, enter one key and press Start. From then on, `claude` sends its requests through the keys you set up. If one key fails, the same request carries on with the next.

> **Before you start**: you need Claude Code 2.1.129 or later. Older versions don't show your models in `/model`. Check yours with `claude --version` and update with `npm install -g @anthropic-ai/claude-code@latest`.

## First-time setup

### 1. Install

Get the installer from the [download page](/en/download). Windows doesn't need administrator rights, and WebView2 is installed for you if it's missing. macOS and Linux each need one extra step the first time; the download page explains it.

### 2. Add a key

Open SynaRoute, choose Claude CLI on the left and press Add provider key:

| Field | What to enter |
| --- | --- |
| Vendor | Pick yours from the list and the address and protocol are filled in. If it isn't there, enter them yourself |
| Base URL | The API address your vendor or relay gave you |
| Key | Encrypted on this computer, never written to a client's config |
| Models | Press Fetch to load the vendor's model list, or type names in |

One key is enough to start. Add more if you want something to fall back on. They are tried from top to bottom, and you can drag them into a different order.

### 3. Press Start

SynaRoute starts listening on `127.0.0.1:47100` and points `~/.claude/settings.json` at that address. The original file is backed up first.

### 4. Open a new terminal and run `claude`

Terminals that were already open don't pick up the new config. Send any message, then go to Logs in SynaRoute to see which key it used.

## Everyday use

- **Close the window**: SynaRoute stays in the system tray and `claude` keeps working.
- **Quit from the tray**: `claude` reports a refused connection. The next time you open SynaRoute, whatever was running starts again. To have it ready when you log in, turn on Auto-start and minimize to tray in Settings.
- **Stop using it**: press Stop, and `~/.claude/settings.json` goes back to what it was.
- **Port**: 47100 by default. If another program has taken it, SynaRoute uses the next free one and writes that to the config. Open a new terminal when that happens.

## What gets written

Start changes only these entries in `~/.claude/settings.json`:

| Field | Value | Why |
| --- | --- | --- |
| `env.ANTHROPIC_BASE_URL` | `http://127.0.0.1:47100` | Points `claude` at your computer |
| `env.ANTHROPIC_AUTH_TOKEN` | A placeholder. An existing value is kept | The CLI needs something here; SynaRoute doesn't check it |
| `env.CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY` | `1` | Lets `/model` list your models |
| `env.ANTHROPIC_MODEL` and `model` | The first key's default model | The default in `/model` |

It also removes `ANTHROPIC_DEFAULT_HAIKU_MODEL`, `ANTHROPIC_DEFAULT_SONNET_MODEL`, `ANTHROPIC_DEFAULT_OPUS_MODEL` and `ANTHROPIC_DEFAULT_FABLE_MODEL` from `env`. These are usually left over from an earlier setup and add entries to `/model` that point at old models.

To see it before it happens, press Config preview. Keys aren't shown there.

## Which model answers

`claude` sends a model name. SynaRoute goes down this list and uses the first match:

1. **Mapping**: this key has a mapping for that name.
2. **Tier**: the name contains `haiku`, `sonnet`, `opus` or `fable`, and you chose a model for that tier.
3. **Same name**: the key's own model list has that exact name.
4. **Fallback model**: the key has a Default fallback model.
5. **First model**: the first model in the key's list.
6. **As sent**: the key has no models at all, so the name goes to the upstream unchanged.

> **Note**: tiers come before exact names. If you choose a model for the Opus tier, every request with `opus` in the name uses it, even when the key offers the model the client asked for. Leave the tier empty if you don't want that.

`claude` only lists models with `claude` or `anthropic` in the name. For anything else, such as `glm-5`, SynaRoute adds the prefix `claude-synaroute-` for the menu and removes it when forwarding. So names with that prefix are normal.

## Switching and key health

What happens when a key is rejected, rate limited, unreachable or out of credit is described in [Key switching and routing policies](/en/docs/routing).

The health mark next to a key comes from a background check, every 60 seconds by default. It is only a hint: real requests still try that key. A key is paused only after several real requests in a row have failed.

## Common questions

### My models don't show up in `/model`

Check in this order: Claude Code is 2.1.129 or later; Claude CLI is started in SynaRoute; the key has models; you opened the terminal after pressing Start.

### Connection refused

SynaRoute isn't running, or Claude CLI isn't started in it. Open SynaRoute, press Start and open a new terminal.

### I keep getting 429, 502 or 503

Those come from the upstream. Logs shows which key it was and what the upstream said. Adding a key from another vendor usually gets you past it.

### The answer came from a different model

Expand the request in Logs to see how the model was chosen. Most often one of the key's tiers has a model set.

### Are my keys written to the config file?

No. `settings.json` only contains a placeholder. The real keys are encrypted in SynaRoute's own store.

### Do the logs contain my conversations?

Not by default. They do if you turn on Log model calls in Settings. Turn it off again once you've found your problem.

## Reporting a problem

Open an issue on [GitHub](https://github.com/EngineeMoMo/SynaRoute/issues) with the exact error message and the file from Export diagnostics in Settings. It contains no keys. If you copy log lines yourself, check them for anything private first.
