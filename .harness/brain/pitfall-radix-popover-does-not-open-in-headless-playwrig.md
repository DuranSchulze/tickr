---
id: pitfall-radix-popover-does-not-open-in-headless-playwrig
type: pitfall
status: active
confidence: medium
scope: testing
created: 2026-12-04
updated: 2026-12-04
source: conversation/2026-12-04
tags: testing,e2e,playwright,ui
refs: src/components/time-tracker/LocationBadge.tsx
---

# Radix popover does not open in headless Playwright

The LocationBadge Radix popover did not open via pointer or keyboard automation in headless Chromium; verify its copy visually or read the underlying getMyLocation payload instead.

## Evidence

- Observed during E2E: DOM click and Enter both failed to open the popover.

## Links

src/components/time-tracker/LocationBadge.tsx
