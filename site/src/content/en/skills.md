# Skills management and Claude Desktop

SynaRoute keeps one managed copy of each Skill, then syncs it to the local Skills folders for Claude CLI and Codex according to the switches you enable. Claude Desktop manages Skills through your Claude account, so it follows a different workflow.

## The short version

- **Claude CLI / Codex**: can sync directly to local folders, including through symlinks.
- **Claude Desktop**: the current public workflow is ZIP upload, not watching a local Skills folder.
- A Skill symlinked into `~/.claude/skills` will not make Claude Desktop discover it or push local changes to your account.

The Claude CLI / Codex switches therefore control local folders only. For Desktop, use the **Desktop ZIP** button on a managed Skill.

## Sync to CLI or Codex

1. Open the **Skills** page in SynaRoute.
2. Install a Skill from discovery, a folder, or a ZIP.
3. Under **Enable after install / restore**, choose Claude CLI, Codex, or both.
4. In Skills settings, choose a sync method:
   - **Automatic**: create a symlink first and fall back to copying when that fails;
   - **Copy only**: always copy the files;
   - **Symlink only**: report an error if a symlink cannot be created.

The default local targets are:

| Client | Local folder |
| --- | --- |
| Claude CLI | `~/.claude/skills/` |
| Codex | `~/.codex/skills/` |

The managed copy is stored in SynaRoute's application data directory by default. You can also move it to the shared `~/.agents/skills/` location, but other tools may scan that folder directly and still discover Skills after a SynaRoute switch is turned off.

## Import into Claude Desktop

Claude Desktop chat and Cowork use Skills from your Claude account. To import one:

1. Click **Desktop ZIP** on a managed Skill and save the exported ZIP.
2. Open `Customize → Skills` in Claude Desktop.
3. Create a Skill, upload the ZIP, and enable it in Claude.

A successful export only means that the ZIP was created; it does not mean the Skill has been uploaded or enabled. Availability also depends on your Claude account's Skills permissions and whether Desktop supports the Skill's dependencies.

## Updating a Desktop Skill

Changes to SynaRoute's managed copy or the CLI / Codex target folders do not follow a symlink into the Claude Desktop account. To update a Desktop Skill, click **Desktop ZIP** again and upload the new package under `Customize → Skills`.

If you only use Claude CLI or Codex, you do not need to export a ZIP; use the matching local target switch. If you also use Desktop, complete the upload step separately.

## Safety boundary

Importing, installing, syncing, and updating a Skill never executes scripts inside it. Desktop ZIP export rejects `.env`, common key / credential files, and content under `.git`, `.svn`, `.ssh`, or `.gnupg` so sensitive files are not bundled accidentally.
