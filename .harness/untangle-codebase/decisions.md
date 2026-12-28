# Tickr structural refactor

The audit starts from the current worktree, which already contains UI picker, geotagging, leaderboard, and deployment changes. Preserve those changes and the existing public behavior. The user opted into comment cleanup and test cleanup. Keep the tests in place until after the structural changes.

The initial source import scan found 582 non-test modules and 2,047 internal edges across web, mobile, and extension. Its cycle candidates include type imports, so use the source before treating any candidate as a runtime cycle.

## Shared UI and feature boundaries

- Give reusable UI and its contracts a stable owner.
  - `TimesheetScreen.tsx` imports its query shape from the route that imports the screen.
  - `MemberRow.tsx` and `MemberAnalyticsRow.tsx` import their data shape from the table that renders them.
  - Calendar, Timesheet, and Workspace Activity reach into Dashboard for `useNowTick`. Entry management and Profile reach into Dashboard for `ConfirmDialog`.
  - The overlap confirmation dialog is in the domain library and reached through a same-name pass-through file.
  - Calendar, Reports, and Workspace Activity reach into Department Analytics for the member activity sheet.
- Centralize behavior shared by entry views, with view-specific state in the screen.
  - Reports and Department Member Detail copy the edit reducer, initial state, and updated-entry projection.
  - Analytics and Reports duplicate page number and time-range presentation logic. Timesheet also copies the page-size options.
- Share picker interaction and date primitives while preserving workflow rules.
  - Single-select, multi-select, grouped client/project, and searchable create pickers separately manage open/search reset, focus, and scroll layout. Their common hook resets the search on close. Entry catalog pickers keep touch-aware autofocus.
  - Select initially rendered outside a dialog because consumers read a ref that changed after render. Dialog now publishes the mounted container through state, and Select, Popover, DropdownMenu, and Tooltip use it.
  - The tag picker used a multi-select to simulate one selected tag. It now chooses one tag directly, and a real creation handler controls whether the create form appears.
  - The entry editor passed client and project creation callbacks through several components without using them. Remove those props and keep draft normalization in the domain library.
  - Date-range pickers duplicate date formatting, sorted range transitions and media subscriptions. Preset ranges and confirmation behavior vary by workflow.
- Share the presentation logic that changes together.
  - Member breakdowns share sorting and pagination. Analytics and Reports share chart hydration and empty-state presentation. Catalog screens share duration formatting, catalog and tracker copy actions share the browser fallback, and the theme controls use the shared theme subscription.

## Server and domain boundaries

- Have server functions depend directly on their domain owner.
  - `tracker.ts` dynamically imports a server barrel that re-exports 28 domain modules even for handlers that use a single export.
  - The transport repeated schema definitions already used by server implementations. Use one schema for each contract and keep the self-profile field restriction explicit.
  - Presets and catalog server implementations import types back from their transport module. Offline config and calendar entry code have similar type-only loops.
- Share workspace state scope and projection where the contracts match.
  - Full and light workspace state duplicate permission checks, catalog queries and output mapping. The shared loader returns named catalog results. The full entry query and the two member lookup strategies preserve their existing query shapes.
- Consolidate client, project, and tag status transitions per entity.
  - Single and bulk mutations repeated the same workspace filter, update, and audit fields. The transition now derives audit rows from the same update. A single request still records an attempted change for an unknown ID.
- Centralize cron authentication and provider throttling at their existing boundaries.
  - The cron routes each parse and compare the bearer header.
  - Daily and weekly report workers share Resend but independently wait on reservations. The weekly worker also owns copies of the throttle singleton queries.
  - Daily and weekly report download routes duplicate private 404/503 responses.

## Cross-surface contracts

- Put query roots and dates under their respective domain owners.
  - Task sync, offline cache and a few views duplicate cache key prefixes. Invalidation and persistence policies should consume the same prefixes while remaining independent.
  - Date-key validation and arithmetic live in Timesheet and are repeated in work interval code. Local date formatting is copied across views. Distinguish browser-local dates from workspace-zone dates.
  - The entry store mixes pure formatters with a React filter hook and a pass-through timing formatter.
  - Offline persistence previously relied on an owner set by a different module. The online app now starts a subscription with an explicit owner. Sign-out cancels queued writes and waits for in-flight cache work before deleting the database.
- Make browser-extension and Android interfaces explicit.
  - The extension captures page information with no reader. Remove capture and its permissions, and set the iframe URL in the script that installs its listeners. Keep both deployed timer message types and relay only the fields the badge consumes.
  - Android downloads and the weekly report web route independently describe the download contract. The web report owns its link and response builders. Android still validates the exact allowed download path and origin locally.
  - Mobile process-death tests reference obsolete web storage APIs. The Android instrumentation calls a loopback fixture module using the current encrypted queue and sign-out APIs. Its WebView runner still needs an Android emulator.

## Comments and tests

- Remove sectional labels and comments that repeat the implementation. Retain constraints for mobile focus, retention, provider throttling, and workspace permissions.
- Replace catalog CSS string assertions with a check that the form is named and dismissible. Keep the brand asset and accessible labeling checks and drop the assertion about wrapper markup.
- Give jsdom workers ownership of Storage on Node releases that provide a competing implementation. The offline sync test waits for router invalidation, and the toast test waits for its lazy import. A regression test verifies that logout cancels a scheduled cache write.

## Verification

- The final static import scan covered 566 production TypeScript modules and 1,718 local runtime edges, with no static cycles.
- Chromium verified picker layout at 320 px and 1440 px, first-open nested portals, keyboard focus restoration, and selecting, replacing, and clearing a tag.
- Chromium loaded the unpacked extension and verified a real toolbar badge update. The Android fixture passed queue migration, encrypted restore, and sign-out restart stages using isolated Chromium processes. Android WebView execution requires a configured SDK, JDK, and emulator.
- The production build passed, as did each client bundle budget.
- Typecheck and lint passed. Vitest passed 825 tests across 128 files. Ten tests requiring a separately configured PostgreSQL database were skipped. The three mobile Node tests passed.
