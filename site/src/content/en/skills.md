# Skills and Claude Desktop

The **Skills** page in SynaRoute keeps one source copy of each Skill and syncs it to the local Skills folders of Claude CLI, Codex and Antigravity, using the switches you turn on. Claude Desktop manages Skills through your Claude account, so it works differently.

## The short version

- **Claude CLI and Codex**: linked or copied into a local folder. With links, edits to the source copy take effect right away.
- **Antigravity**: only reads real folders, so it always gets a copy.
- **Claude Desktop**: needs a ZIP upload. It does not scan local Skills folders, so linking a Skill into `~/.claude/skills` won't make it appear there, and local changes are never sent to your account.

The tool switches on the page only control local folders. For Claude Desktop, use the **Desktop ZIP** button on a Skill.

## Sync to Claude CLI, Codex and Antigravity

1. Open the **Skills** page in SynaRoute.
2. Install a Skill from **Discover**, a folder or a ZIP file.
3. Under **Enable after installation / restore**, choose one or more tools. After that, each Skill has its own switches.
4. In **Storage & sync**, choose a sync method:
   - **Auto**: try a link first and copy the files if that fails;
   - **Links only**: report an error if a link can't be created, and never copy instead;
   - **Copies only**: always copy the files.

The default folders are:

| Tool | Local folder |
| --- | --- |
| Claude CLI | `~/.claude/skills/` |
| Codex | `~/.codex/skills/` |
| Antigravity | `~/.gemini/config/skills/` |

If you have set `CLAUDE_CONFIG_DIR` or `CODEX_HOME`, SynaRoute uses those folders instead.

- **Links on Windows** are directory junctions, so they need neither administrator rights nor Developer Mode.
- **Tools that get copies**, including Antigravity, need a **Resync** after you edit the source copy.
- **If Antigravity isn't found**, its switch is unavailable, and SynaRoute won't create its configuration folder. Install Antigravity, run it once, then refresh the page.

The source copy lives in the SynaRoute data folder by default. You can move it to the shared `~/.agents/skills/` folder, but Codex reads that folder directly. Turning a Skill off for Codex in SynaRoute then has no effect, and other tools may find it there too.

## See the list before anything changes

**Resync** and **Preview & save** first list what will be created, updated or removed in each tool's folder. Nothing happens until you confirm. If the folders change in the meantime, SynaRoute refuses to continue and asks you to preview again.

These count as conflicts, and SynaRoute never overwrites them:

- a folder with the same name but different content;
- a copy made by SynaRoute that has been edited since;
- a link that points somewhere else, or a file with the same name.

**Resync** skips conflicts and finishes the rest. When you change the storage location or sync method, any conflict prevents saving, and if one step fails, everything done so far is rolled back.

## Take over Skills a tool already had

When you import a Skill that already sits in a tool's folder, SynaRoute saves a separate source copy. The original folder stays as it is and can't be switched off here. To manage it in one place, click **Take over** on the Skill: SynaRoute saves the original under **Backups & restore**, then replaces it with a link or a copy that you can switch on and off.

This only works when the content matches the source copy. If the content differs or the folder contains `.git`, SynaRoute leaves it alone.

If several unmanaged Skills are found, click **Import all** to bring them in together. You can also tick the option to take over the originals after import. Skills with the same name but different content are not imported; they are listed separately.

## Check folders

**Check folders** only reads and never changes a file. It lists what is in the three tool folders and points out broken links, conflicts, duplicate Skills, copies that are out of date and temporary folders left by an interrupted run, each with advice on what to do.

## Import into Claude Desktop

Claude Desktop chat and Cowork use the Skills in your Claude account. To import one:

1. Click **Desktop ZIP** on a managed Skill and save the exported ZIP.
2. Open `Customize → Skills` in Claude Desktop.
3. Create a Skill, upload the ZIP and enable it in Claude.

A successful export only means that the ZIP was created, not that the Skill has been uploaded or enabled. Whether it works also depends on the Skills permissions of your Claude account and on whether Claude Desktop supports what the Skill needs.

## Update a Skill in Claude Desktop

When the source copy or a local tool folder changes, the copy in your Claude account does not. To update it, click **Desktop ZIP** again and upload the new package under `Customize → Skills`.

If you only use Claude CLI, Codex or Antigravity, you don't need a ZIP. Turning on the switch for that tool is enough.

## Safety boundary

Importing, installing, syncing and updating never run the scripts inside a Skill, and a backup is made before every update and uninstall. Desktop ZIP export refuses `.env`, common key and credential files, and anything under `.git`, `.svn`, `.ssh` or `.gnupg`, so sensitive files are not uploaded by accident.
