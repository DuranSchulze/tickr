# Brain

Durable Harness memory for this project. Generated on 2026-12-28 by `harness-brain.sh index`.

Entries: 13 active, 0 proposed, 0 stale, 0 retired.

## Active

- [Graphify and gh are unavailable on this Windows machine](constraint-graphify-and-gh-are-unavailable-on-this-windows-.md) - constraint, environment, confidence high. Graphify cannot be installed here because tree-sitter requires Microsoft Visual C++ 14.0 or newer Build Tools under Python 3.15; gh is not installed, so GitHub
- [Passive location polling never prompts and respects policy](constraint-passive-location-polling-never-prompts-and-respe.md) - constraint, geotagging, confidence high. Passive location polling (useMyLocation) must not trigger a permission prompt: it reads a device fix only when permission is already granted, and the badge and
- [Motion standards](convention-motion-standards.md) - convention, motion, confidence high. The project motion standards in DESIGN.md are the default for every surface.
- [Reuse prefetched device fix at entry creation](decision-reuse-prefetched-device-fix-at-entry-creation.md) - decision, geotagging, confidence high. Timer start and manual entry creation reuse the most recent device geolocation fix captured within 90 seconds via resolveEntryDeviceLocation, falling back to a
- [Standardize location confidence labels](decision-standardize-location-confidence-labels.md) - decision, geotagging, confidence high. Location estimates use Device estimate, Network estimate, or Unavailable consistently across the badge, entry origin, entry map, and timer status; source is sta
- [Network IP geolocation is cached server-side for 24 hours](fact-network-ip-geolocation-is-cached-server-side-for.md) - fact, geotagging, confidence high. Network IP geolocation resolves server-side and caches results for 24 hours per IP in geoip.ts; badge polling warms the cache, and entry origins read the IP fro
- [Drizzle migrations need DIRECT_URL](pitfall-drizzle-migrations-need-direct-url.md) - pitfall, database, confidence high. drizzle.config.ts reads DIRECT_URL, which may be unset in local .env.local; supply DIRECT_URL from DATABASE_URL for the migration process and confirm pending mi
- [Precheck active timers before E2E entry creation](pitfall-precheck-active-timers-before-e2e-entry-creation.md) - pitfall, testing, confidence high. The available account and workspace contain real data and may have an open timer; E2E entry creation must precheck time_entries for an open row (ended_at is nul
- [Radix popover does not open in headless Playwright](pitfall-radix-popover-does-not-open-in-headless-playwrig.md) - pitfall, testing, confidence medium. The LocationBadge Radix popover did not open via pointer or keyboard automation in headless Chromium; verify its copy visually or read the underlying getMyLocat
- [Spawned dev server survives the parent script](pitfall-spawned-dev-server-survives-the-parent-script.md) - pitfall, environment, confidence high. Starting pnpm dev from an automated script can leave the vite child listening on port 3000 after the parent exits; stop the process tree and verify the port is
- [Migrations must be non-destructive](preference-migrations-must-be-non-destructive.md) - preference, database, confidence high. The user requires database migrations to be non-destructive: never delete data or override the existing database. Inspect pending SQL, confirm it is additive, t
- [Leaderboard goal timekeeping habits or work performance](question-leaderboard-goal-timekeeping-habits-or-work-perf.md) - question, leaderboard, confidence medium. It is undecided whether the Trackly leaderboard should optimize timekeeping habits (complete, timely records) or recognize work performance (verified outcomes a
- [Should stopping a timer record an end location](question-should-stopping-a-timer-record-an-end-location.md) - question, geotagging, confidence medium. Entries store location origin at start only. It is undecided whether stopping or ending a task should refresh or add an end-location observation.

Review older entries with `harness-brain.sh stale` and archive them with `harness-brain.sh prune`. Archived entries live in `archive/`.
