# SynaRoute v0.1.115

Download the installer for your platform from the assets below.

## Changes

- Refined the desktop workspace surfaces with a tighter sidebar, lighter selection states and clearer Apple-inspired hierarchy.
- Removed oversized purple glows and gradients from the desktop shell in favor of restrained translucency, borders and depth.
- Split non-critical homepage content into a deferred continuation module so the first website view loads less work up front.
- Added asynchronous image decoding to the website routing example and reduced the homepage production bundle.

## Verification

- Root frontend production build and Tailwind token checks passed.
- Website production build passed with homepage code split into deferred content.
- Website i18n, SEO, transparency and forbidden-content checks passed.
- Git diff whitespace checks passed.

Platform packages are built and signed by GitHub Actions. The updater manifest is generated from the signed release assets after all platform builds complete.
