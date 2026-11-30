# SynaRoute v0.1.113

Download the installer for your platform from the assets below.

## Changes

- Rebuilt the desktop shell with a wider grouped sidebar, local-service status card and persistent workspace chrome.
- Added a quiet Apple-inspired top bar with current page context, proxy state and command palette access.
- Reworked the route overview into a clearer status summary, route map and responsive client card grid.
- Raised page headers and proxy controls into grouped surfaces with consistent spacing and state hierarchy.
- Added responsive handling for narrow content areas so Chinese labels remain readable at common desktop window sizes.

## Verification

- Frontend tests passed with 418 tests across 59 files.
- Frontend production build and Tailwind token checks passed.
- Browser preview verified the overview and client configuration pages after the redesign.

Platform packages are built and signed by GitHub Actions. The updater manifest is generated from the signed release assets after all platform builds complete.
