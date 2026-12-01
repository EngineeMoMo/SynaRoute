# SynaRoute v0.1.116

Download the installer for your platform from the assets below.

## Changes

- Added unified local session management for Codex, Claude Code and Claude Desktop Code.
- Added project grouping, search, archive/source filters, resume-command copying and per-session details.
- Added safe Codex session deletion with backups, undo, related-index cleanup and conflict protection.
- Improved Codex session cataloging, pagination, archive/deletion handling and local-host isolation.
- Kept the Grok adapter and storage support available, but temporarily hid the Grok entry from the session UI and combined view.
- Added regression coverage for multi-client loading, caching, search races, deletion/undo and session synchronization.

## Verification

- Frontend session tests passed after hiding Grok; TypeScript, Vite and Tailwind checks passed.
- Codex Rust regression tests passed with 202 tests passing and 3 existing tests ignored.
- Claude/Grok adapter tests passed with 14 tests passing and 1 read-only probe ignored.
- Windows NSIS/MSI packages were built locally with 40/40 frontend chunks embedded.
- Both updater signatures, release-bundle audit, forbidden-content checks, ratchet checks and whitespace checks passed.

Platform packages are built and signed by GitHub Actions. The updater manifest is generated from the signed release assets after all platform builds complete.
