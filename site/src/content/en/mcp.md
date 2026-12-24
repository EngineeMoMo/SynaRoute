# Connecting through MCP

MCP is a standard way for coding tools to call outside features. Once it's connected, one sentence in Codex or Claude Code puts several models on a question and brings back a single combined answer.

It only answers. It doesn't change files. Whether to act on the advice is up to your client and you.

## Connect

First choose a decider for this client on the Brain Aggregation page and turn it on. See [Using Brain Aggregation](/en/docs/brain).

### In one click

1. On the Brain Aggregation page, pick the client at the top: Claude CLI, Codex or Claude Desktop.
2. Press Connect next to Connect to client.
3. Restart that client.

To undo it, press Disconnect.

### By hand

Settings, under MCP Server, lists one address per client with a Copy button. **Keep the last part of the address.** It tells SynaRoute who is calling and which keys to use.

The default port is 9527. If it's taken, SynaRoute uses the next free one, so go by what Settings shows.

For Claude Code, run this in a terminal:

```bash
claude mcp add --transport http --scope user synaroute http://127.0.0.1:9527/mcp/claude-cli
```

For Codex, add this to `~/.codex/config.toml`:

```toml
[mcp_servers.synaroute]
url = "http://127.0.0.1:9527/mcp/codex"
tool_timeout_sec = 600
```

A consultation can take a minute or two, and both clients give up after 60 seconds by default. That's what `tool_timeout_sec` is for in Codex. In Claude Code, open `~/.claude.json` and add `"timeout": 600000` to the `synaroute` entry. One-click setup does this for you.

## Use it

Just ask, for example:

```text
Use synaroute_ai to review the security of src/auth
```

To have it used on hard problems without asking each time, add a line to the project's `CLAUDE.md` (`AGENTS.md` for Codex):

```markdown
For complex code reviews, design decisions or hard bugs, call synaroute_ai first and pass the absolute path of this project as cwd.
```

## Tool parameters

| Parameter | Required | Meaning |
| --- | --- | --- |
| `prompt` | Yes | What to ask |
| `cwd` | No | Absolute path of the project. Include it for questions about code; without it, the folder set in the app is used |
| `languageHint` | No | Language of the answer, such as `en`. By default it follows the question |
| `images` | No | Image paths, relative to `cwd` |

You can send up to 4 images of 5 MB each, as png, jpg, jpeg, gif or webp. If one of them can't be used, the whole call fails and says why, instead of quietly leaving it out. The members' models have to support images too.

## What comes back

`content[0].text` is the answer. If members failed, or only the decider answered, a second text block says so.

Programs that need details can read `_meta.synaroute`: where the answer came from (`source`), members, decider, project folder, number of files found and time taken. `source` is `synthesis` when several members were combined, `solo` when the decider answered alone, and `members` when the decider failed and the members' answers were kept.

If a round produced nothing usable, `isError` is `true`.

## Common questions

### The client can't connect

Check in Settings, under MCP Server, that it's running, and that the address in the client matches the one shown there. The port may not be 9527.

### It says Brain Aggregation isn't enabled

The message names the client. Switch to that client on the Brain Aggregation page, choose a decider and turn it on.

### Will it change my files?

No. It only returns text. Your client is what edits files, with the permissions you gave it.

### Can anyone else connect?

No. It only accepts connections from this computer and refuses requests coming from web pages. Other programs on the same computer can call it, though, so don't forward the port to the internet.
