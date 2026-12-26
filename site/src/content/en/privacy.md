# Privacy policy

This page explains what data the SynaRoute app and this website handle: where it is kept, who receives it and how to delete it.

In one sentence: the app runs on your computer, there are no accounts and there is no server of ours. Your keys and conversations go only to the upstreams you set up yourself.

## 1. The app

### What isn't collected

You don't register or sign in. There are no usage statistics, and logs, settings and crash details are never sent to us.

### Where data is kept

| What | Where |
| --- | --- |
| Settings: key names, addresses, models, options | `config.json` in the data folder |
| Keys, encrypted | `secrets.enc` in the data folder |
| Usage figures, backups made before changes | The data folder |
| Logs | The log folder shown in Settings |

The data folder is `%APPDATA%\SynaRoute` on Windows, `~/Library/Application Support/SynaRoute` on macOS and `~/.local/share/SynaRoute` on Linux (or under `XDG_DATA_HOME` if you set it). If you set the environment variable `SYNAROUTE_DATA_DIR`, that folder is used instead.

### How keys are protected

- **Windows** encrypts them with DPAPI, so only your Windows account can open them.
- **macOS** encrypts them with a random key that is stored in Keychain.
- **Linux** requires a master password before any key can be saved.

On Windows and macOS you can choose a master password too. You then enter it each time the app opens. If you forget it, the keys can't be recovered and have to be entered again.

Encryption protects the file if someone copies it. **It can't protect you from a program already running under your account.**

### What the logs record

By default: the time, which client, which key, which model, status code and duration, and whether the key was switched.

If you turn on Log model calls, logs also contain **your full conversations, including the system prompt**. It's off by default. Turn it on only while you're tracking down a problem.

Logs are written to this computer and nowhere else.

### What the app connects to

These happen whenever the app is running:

| Where | Why | What is sent |
| --- | --- | --- |
| The addresses you entered in your keys | Forwarding requests, loading model lists, checking whether keys work (every 60 seconds by default), checking balances | The key, and when forwarding, the request itself |
| github.com | Looks for a new version of SynaRoute every 30 minutes. It downloads one only when you choose to update | None of your data |
| jsDelivr, or raw.githubusercontent.com if that fails | Downloads a public price list once a day, used to estimate cost | None of your data |

You can enter your own address for balance checks, and it's then used as written. Keys for StepFun's international site (`.ai`) are checked at `api.stepfun.com`.

These happen only if you turn the feature on, set it up or click it:

| Feature | Where | What is sent |
| --- | --- | --- |
| Brain Aggregation | The addresses of the keys your members and decider use | Your question, plus any project files and images you allow it to read |
| Intent routing | The address of the judge key you chose | Your latest message and the rules |
| Dynamic reasoning | The service you chose. With Laya on your own computer, nothing leaves it | The text of your question |
| Installing Laya | python.org, PyPI, PyTorch and Hugging Face. With the mirror option on, the model comes from hf-mirror.com instead | None of your data |
| Checking, installing or updating under Apps | npm, PyPI, GitHub, Homebrew and the download sites of each app's own maker | None of your data |
| Discovering, installing or updating under Skills | GitHub or a GitLab repository you added; skills.sh for searches | What you search for, or the repository name |

The app doesn't contact anything else on its own. Every connection reveals your IP address to the other side; that's how networks work.

### Sensitive content check

The check in Routing policies runs on this computer and sends nothing to anyone. With Warn only, the original text still goes to the upstream. It doesn't catch everything: images, attachments and encrypted reasoning aren't checked, and neither are clients that don't go through SynaRoute or consultations started on the Brain Aggregation page.

### Deleting your data

1. On each client's page, press Stop, and Revert managed changes where there is one. That restores the client's config.
2. Note the log folder shown in Settings, then quit the app from the tray.
3. Uninstall it, then delete the data folder and the log folder.

Settings, diagnostics and conversations you exported stay wherever you saved them. The `.synaroute.bak` files next to client configs are copies from before SynaRoute was connected and may contain keys for other vendors. Delete them too once you don't need them.

## 2. This website

This is a static site on GitHub Pages.

- There are no cookies, no ads and no analytics.
- If you switch between light and dark, that choice is kept in your browser and sent to no one.
- The home page, download page and changelog ask GitHub's public API for the latest version. The result is kept in the current tab and is gone when you close it.
- Images, fonts and scripts all come from this site. Nothing is loaded from anyone else.
- GitHub, as the host, may keep access logs, including IP addresses, under its own policy.

## 3. The vendors you use

Every vendor or relay you enter in SynaRoute is an independent third party. Your requests go to them and are handled under their terms, so please read those first.

## 4. Changes

This page is updated along with the app. Every change can be found in the [GitHub repository](https://github.com/EngineeMoMo/SynaRoute).
