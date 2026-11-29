# SynaRoute v0.1.112

Download the installer for your platform from the assets below.

## Changes

- Added cache-aware session affinity with warm-session expiry and release conditions for failures, circuit breaks, quota, budget, balance and configuration changes.
- Added `Smart` and `Ordered` route-group strategies with health, balance, budget, quota-window and model-serviceability checks before fallback.
- Unified scene settings into configuration profiles with preview, fingerprint validation and client synchronization.
- Added privacy redaction before model and upstream selection, including recursive tool-argument handling and fail-closed behavior for unsupported encrypted or binary content.
- Added local subscription-account discovery for Claude Code and Codex authentication files. Discovery is opt-in, bounded, does not return tokens, and does not import accounts into the route pool.
- Refined the desktop app and website around a quieter Apple-inspired system interface with clearer state feedback and reduced promotional decoration.
- Updated Vite, DOMPurify and PostCSS selector parsing dependencies.

## Verification

- Frontend tests passed with 418 tests across 59 files.
- Rust tests passed with 1,783 passed, 0 failed and 20 ignored.
- Website and desktop builds passed.
- Dependency audits reported 0 vulnerabilities for the application and website.
- Forbidden-content, secret, site, ratchet and release-policy checks passed.

Platform packages are built and signed by GitHub Actions. The updater manifest is generated from the signed release assets after all platform builds complete.

Already using SynaRoute can update in-app from v0.1.26 onward.

If you are on v0.1.23 or earlier, install this release over your existing copy once. The update signing key was rotated, so those versions cannot verify newer signatures. Your settings, keys and usage history live in the system application-data directory.
