/**
 * Offline end-to-end check (offline-mode check C17) in a real browser with the
 * real service worker, against a running production build.
 *
 *   pnpm build && node .output/server/index.mjs   (on a NON-production DB)
 *   E2E_BASE_URL=http://localhost:3100 \
 *   E2E_DATABASE_URL=<same database> E2E_DATABASE_HOST_PREFIX=<its host prefix> \
 *   pnpm test:e2e
 *
 * Creates one synthetic member, workspace, client, project and tag. Refuses
 * any database whose host does not start with E2E_DATABASE_HOST_PREFIX.
 */
import { chromium } from 'playwright'
import type { Page } from 'playwright'
import { Client } from 'pg'

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3100'
const results: Array<{ step: string; ok: boolean; detail: string }> = []

function record(step: string, ok: boolean, detail = '') {
  results.push({ step, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? ` — ${detail}` : ''}`)
}

function databaseUrl(): string {
  const url = process.env.E2E_DATABASE_URL
  const prefix = process.env.E2E_DATABASE_HOST_PREFIX
  if (!url || !prefix) {
    throw new Error('Set E2E_DATABASE_URL and E2E_DATABASE_HOST_PREFIX.')
  }
  const host = new URL(url).hostname
  if (!host.startsWith(prefix)) {
    throw new Error(`Refusing to use ${host}: not ${prefix}*`)
  }
  return url
}

async function liveStatus(page: Page) {
  return (
    (await page
      .locator('[data-sync-status]')
      .filter({ visible: true })
      .first()
      .textContent({ timeout: 500 })
      .catch(() => '')) ?? ''
  )
}

async function waitForStatus(page: Page, pattern: RegExp, timeoutMs: number) {
  const until = Date.now() + timeoutMs
  let last = ''
  while (Date.now() < until) {
    last = await liveStatus(page)
    if (pattern.test(last)) return { ok: true, last }
    await page.waitForTimeout(250)
  }
  return { ok: false, last }
}

async function selectCaptureCatalog(
  page: Page,
  project: string,
  task?: string,
) {
  await page
    .getByRole('button', {
      name: /Client \/ Project|E2E (Project|Review Project)/,
    })
    .filter({ visible: true })
    .first()
    .click()
  await page
    .getByLabel('Search clients, projects or tasks')
    .fill(task ?? project)
  if (task) {
    await page.getByRole('button', { name: 'Show tasks', exact: true }).click()
  }
  await page
    .getByText(task ?? project, { exact: true })
    .filter({ visible: true })
    .first()
    .click()
  const noTag = page
    .getByText('No tag', { exact: true })
    .filter({ visible: true })
    .first()
  if (await noTag.isVisible()) {
    await noTag.click()
    await page
      .getByRole('dialog')
      .filter({ has: page.getByRole('textbox', { name: 'Search tags…' }) })
      .getByRole('button', { name: 'E2E Tag', exact: true })
      .click()
    await page.keyboard.press('Escape')
  }
}

async function captureTimer(
  page: Page,
  description: string,
  project: string,
  task?: string,
) {
  await page
    .getByRole('tab', { name: 'Timer', exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await page
    .getByRole('button', { name: /Start timer/ })
    .filter({ visible: true })
    .first()
    .waitFor()
  await page
    .getByRole('button', { name: 'Add entry', exact: true })
    .filter({ visible: true })
    .first()
    .waitFor({ state: 'hidden' })
  await selectCaptureCatalog(page, project, task)
  const timerDescription = page
    .getByPlaceholder('What are you working on?')
    .filter({ visible: true })
    .first()
  await timerDescription.fill(description)
  await timerDescription.press('Tab')
  await page
    .getByRole('button', { name: /Start timer/ })
    .filter({ visible: true })
    .first()
    .click()
  await page.waitForTimeout(2500)
  await page
    .getByRole('button', { name: /Stop timer/ })
    .filter({ visible: true })
    .first()
    .click()
}

async function captureManual(page: Page, description: string, project: string) {
  await page
    .getByRole('tab', { name: 'Manual entry', exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await page
    .getByRole('button', { name: 'Add entry', exact: true })
    .filter({ visible: true })
    .first()
    .waitFor()
  await page
    .getByRole('button', { name: /Start timer/ })
    .filter({ visible: true })
    .first()
    .waitFor({ state: 'hidden' })
  await selectCaptureCatalog(page, project)
  await page
    .getByPlaceholder('Task description', { exact: true })
    .filter({ visible: true })
    .first()
    .fill(description)
  await page
    .getByRole('button', { name: 'Add entry', exact: true })
    .filter({ visible: true })
    .first()
    .click()
}

async function visibleText(page: Page, value: string) {
  return page
    .getByText(value, { exact: true })
    .filter({ visible: true })
    .first()
    .waitFor({ timeout: 10_000 })
    .then(
      () => true,
      () => false,
    )
}

async function pendingCaptureDetails(page: Page) {
  await page
    .getByRole('button', { name: /Open sync details/ })
    .filter({ visible: true })
    .first()
    .click()
  const drawer = page.getByRole('dialog', { name: 'Sync status' })
  await drawer
    .getByRole('heading', { name: 'Waiting to sync (3)', exact: true })
    .waitFor()
  const details = (await drawer.getByRole('listitem').allTextContents())
    .map((entry) => entry.replace(/Saved .*? · /, ''))
    .sort()
  await page.keyboard.press('Escape')
  await drawer.waitFor({ state: 'hidden' })
  return details
}

async function acceptOverlapIfShown(page: Page) {
  const saveAnyway = page.getByRole('button', {
    name: 'Save anyway',
    exact: true,
  })
  if (
    await saveAnyway.waitFor({ timeout: 3000 }).then(
      () => true,
      () => false,
    )
  ) {
    await saveAnyway.click()
  }
}

/** True once the shell is cached and the snapshot + tracker cache are stored. */
async function offlineReady(page: Page) {
  return page.evaluate(async () => {
    const shell = await caches.match('/app/time-tracker?offline-shell=1')
    const keys = await new Promise<IDBValidKey[]>((resolve) => {
      const open = indexedDB.open('trackly-offline')
      open.onsuccess = () => {
        const db = open.result
        if (!db.objectStoreNames.contains('cache')) {
          db.close()
          return resolve([])
        }
        const req = db.transaction('cache').objectStore('cache').getAllKeys()
        req.onsuccess = () => {
          db.close()
          resolve(req.result)
        }
        req.onerror = () => {
          db.close()
          resolve([])
        }
      }
      open.onerror = () => resolve([])
    })
    const registration = await navigator.serviceWorker.getRegistration()
    return {
      controlled: !!navigator.serviceWorker.controller,
      worker: registration
        ? (registration.active?.state ??
          registration.waiting?.state ??
          registration.installing?.state ??
          'none')
        : 'unregistered',
      caches: await caches.keys(),
      shell: !!shell,
      cacheRecords: keys.length,
      ownTimesheet: keys.some((key) => String(key).includes('q:["timesheet"')),
      trackerData: keys.some((key) =>
        String(key).endsWith('q:["tracker-state"]'),
      ),
    }
  })
}

async function main() {
  const db = new Client({ connectionString: databaseUrl() })
  const browser = await chromium.launch()
  try {
    await db.connect()
  } catch (error) {
    await browser.close()
    throw error
  }
  const context = await browser.newContext({
    baseURL,
    serviceWorkers: 'allow',
    viewport: { width: 1280, height: 900 },
  })
  let offline = false
  await context.route('**/*', (route) => {
    // Worker requests can outlive the page's network emulation. Block the
    // worker's upstream fetches too while it continues to serve its cache.
    if (offline && route.request().serviceWorker()) {
      return route.abort('internetdisconnected')
    }
    return route.fallback()
  })
  async function setOffline(value: boolean) {
    offline = value
    await context.setOffline(value)
  }
  const stamp = Date.now()
  const email = `offline-e2e+${stamp}@tickr-offline-test.dev`
  let memberId = ''

  try {
    // ── Setup: synthetic member, workspace and catalogs ──────────────────────
    const signUp = await context.request.post('/api/auth/sign-up/email', {
      headers: { Origin: baseURL },
      data: { email, password: `Offline-${stamp}-pw`, name: 'Offline E2E' },
    })
    if (!signUp.ok()) throw new Error(`Sign-up failed: ${signUp.status()}`)
    const page = await context.newPage()
    page.setDefaultTimeout(10_000)
    await page.goto('/onboarding')
    await page.waitForLoadState('networkidle')
    const createButton = page.getByRole('button', {
      name: /Create a workspace/,
    })
    if (
      !(await createButton.isVisible({ timeout: 15_000 }).catch(() => false))
    ) {
      const text = (await page.locator('body').innerText()).slice(0, 500)
      throw new Error(
        `Onboarding did not offer a workspace at ${page.url()}: ${text}`,
      )
    }
    await createButton.click()
    await page.getByPlaceholder('Acme Inc.').fill(`Offline E2E ${stamp}`)
    await page.getByRole('button', { name: 'Create workspace' }).click()
    await page.waitForURL(/\/app\//, { timeout: 30_000 })

    const { rows } = await db.query<{ id: string; workspace_id: string }>(
      `select wm.id, wm.workspace_id from workspace_members wm
         join users u on u.id = wm.user_id where u.email = $1 limit 1`,
      [email],
    )
    if (!rows[0]) throw new Error('Workspace was not created')
    memberId = rows[0].id
    const workspaceId = rows[0].workspace_id
    const id = (s: string) => `e2e${stamp}${s}`.slice(0, 30)
    await db.query(
      `insert into clients (id, workspace_id, name) values ($1, $2, 'E2E Client')`,
      [id('c'), workspaceId],
    )
    await db.query(
      `insert into projects (id, workspace_id, client_id, name)
       values ($1, $2, $3, 'E2E Project'), ($4, $2, $3, 'E2E Review Project')`,
      [id('p'), workspaceId, id('c'), id('review')],
    )
    await db.query(
      `insert into tags (id, workspace_id, name) values ($1, $2, 'E2E Tag')`,
      [id('t'), workspaceId],
    )
    await db.query(
      `insert into project_tasks (id, workspace_id, project_id, name)
       values ($1, $2, $3, 'E2E Cached Task')`,
      [id('task'), workspaceId, id('p')],
    )
    await db.query(
      `insert into time_entries
        (id, workspace_id, workspace_member_id, description, project_id, started_at, ended_at, duration_seconds)
       values ($1, $2, $3, 'E2E cached timesheet entry', $4, now() - interval '2 hours', now() - interval '1 hour', 3600)`,
      [id('cached'), workspaceId, memberId, id('p')],
    )
    console.log(`setup: member ${memberId} in workspace ${workspaceId}`)

    // ── Online visits prime the shell, snapshot and cache ────────────────────
    await page.goto(`/app/timesheet?memberId=${encodeURIComponent(memberId)}`)
    await page.waitForLoadState('networkidle')
    let primedTimesheet = (await offlineReady(page)).ownTimesheet
    for (let i = 0; i < 30 && !primedTimesheet; i++) {
      await page.waitForTimeout(250)
      primedTimesheet = (await offlineReady(page)).ownTimesheet
    }
    record('Online own-timesheet visit saves a cache record', primedTimesheet)
    await page.goto('/app/analytics')
    await page.waitForLoadState('networkidle')
    await page.goto('/app/time-tracker')
    await page.waitForLoadState('networkidle')
    let ready = await offlineReady(page)
    for (
      let i = 0;
      i < 40 && !(ready.shell && ready.trackerData && ready.controlled);
      i++
    ) {
      await page.waitForTimeout(500)
      if (i === 10 && !ready.controlled) await page.reload()
      ready = await offlineReady(page)
    }
    record(
      'Online visit caches the neutral shell and the encrypted snapshot',
      ready.shell && ready.trackerData && ready.controlled,
      JSON.stringify(ready),
    )

    // The cached shell must not contain this member's data (decision Q2).
    const shellText = await page.evaluate(async () => {
      const res = await caches.match('/app/time-tracker?offline-shell=1')
      return res ? res.text() : ''
    })
    record(
      'Cached shell holds no user data',
      shellText.length > 0 &&
        !shellText.includes(email) &&
        !shellText.includes('E2E Project') &&
        !shellText.includes('Offline E2E'),
    )
    const cachedServerFunction = await page.evaluate(async () => {
      const cacheNames = await caches.keys()
      for (const name of cacheNames) {
        const cache = await caches.open(name)
        if (
          (await cache.keys()).some(({ url }) =>
            new URL(url).pathname.startsWith('/_serverFn/'),
          )
        )
          return true
      }
      return false
    })
    record(
      'Server function responses are absent from Cache Storage',
      !cachedServerFunction,
    )

    // ── Offline reload opens the tracker ─────────────────────────────────────
    await setOffline(true)
    const t0 = Date.now()
    await page.reload()
    const banner = page.getByText('You are offline.', { exact: false })
    const opened = await banner
      .waitFor({ timeout: 10_000 })
      .then(() => true)
      .catch(() => false)
    const openMs = Date.now() - t0
    record(
      'Offline reload opens the tracker with the offline banner (≤ 3 s)',
      opened && openMs <= 3000,
      `${openMs} ms`,
    )
    record(
      'Never redirected to onboarding offline',
      !page.url().includes('/onboarding'),
      page.url(),
    )
    const offlineStatus = await waitForStatus(page, /^Offline/, 10_000)
    record('Pill reports offline', offlineStatus.ok, offlineStatus.last)

    await page.setViewportSize({ width: 360, height: 780 })
    const compactStatus = page.getByRole('button', {
      name: /Sync status: Offline/,
    })
    await compactStatus.waitFor()
    const compactBounds = await compactStatus.boundingBox()
    const liveRegion = page
      .locator('[data-sync-status]')
      .filter({ visible: true })
      .first()
    record(
      'Compact offline status has a 44px target and a polite live region',
      !!compactBounds &&
        compactBounds.height >= 44 &&
        compactBounds.width >= 44 &&
        (await liveRegion.getAttribute('aria-live')) === 'polite',
    )
    await page.setViewportSize({ width: 1280, height: 900 })
    await captureTimer(
      page,
      'Offline site visit',
      'E2E Project',
      'E2E Cached Task',
    )
    await captureManual(page, 'Offline manual entry', 'E2E Project')
    const pending = await waitForStatus(page, /3 pending/, 10_000)
    const captured = await pendingCaptureDetails(page)
    await page.reload()
    const restored = await waitForStatus(page, /3 pending/, 10_000)
    const capturedAfterReload = await pendingCaptureDetails(page)
    record(
      'Timer and manual capture survive offline reload',
      pending.ok &&
        restored.ok &&
        captured.some((entry) =>
          entry.includes('Timer start: Offline site visit'),
        ) &&
        captured.some((entry) => entry.includes('Timer stop:')) &&
        captured.some((entry) =>
          entry.includes('Manual entry: Offline manual entry'),
        ) &&
        JSON.stringify(captured) === JSON.stringify(capturedAfterReload),
      restored.last,
    )

    await page.getByRole('button', { name: 'Analytics', exact: true }).click()
    await page.getByRole('link', { name: 'Insights', exact: true }).click()
    await page.waitForURL(/\/app\/analytics/)
    const analyticsOffline = await visibleText(page, 'Online required')
    record(
      'Analytics shows "Online required" offline',
      analyticsOffline,
      analyticsOffline
        ? undefined
        : (await page.locator('main').innerText()).slice(0, 650),
    )
    await page.getByRole('link', { name: 'Timesheet', exact: true }).click()
    await page.waitForURL(/\/app\/timesheet/)
    const ownTimesheetRow = page.getByRole('row').filter({ hasText: email })
    const timesheetOffline = await ownTimesheetRow
      .getByRole('cell', { name: '1:00:00', exact: true })
      .waitFor({ timeout: 10_000 })
      .then(
        () => true,
        () => false,
      )
    record(
      'Own timesheet renders the seeded entry offline',
      timesheetOffline,
      timesheetOffline
        ? undefined
        : (await page.locator('main').innerText()).slice(0, 650),
    )

    // Keep the browser online while the health probe itself fails.
    await page.route('**/api/health*', (route) => route.abort('failed'))
    await setOffline(false)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    const unreachable = await waitForStatus(page, /^Offline.*3 pending/, 10_000)
    const beforeReplay = await db.query(
      'select id from time_entries where workspace_member_id = $1 and client_mutation_id is not null',
      [memberId],
    )
    record(
      'Failed health probe retains queued work',
      unreachable.ok && beforeReplay.rowCount === 0,
      unreachable.last,
    )
    await page.unroute('**/api/health*')

    // Commit the first manual replay, then drop its response. A retry must use
    // the same mutation ID and leave the server with a single manual entry.
    const manualRequests: string[] = []
    let committedMutationId: string | undefined
    const serverFunction = /\/_serverFn\//
    await page.route(serverFunction, async (route) => {
      const request = route.request()
      const body = request.postData() ?? ''
      if (
        request.method() !== 'POST' ||
        !body.includes('Offline manual entry')
      ) {
        await route.continue()
        return
      }
      manualRequests.push(body)
      if (manualRequests.length === 1) {
        const response = await route.fetch()
        const committed = await db.query<{ client_mutation_id: string }>(
          'select client_mutation_id from time_entries where workspace_member_id = $1 and description = $2',
          [memberId, 'Offline manual entry'],
        )
        if (response.ok())
          committedMutationId = committed.rows[0]?.client_mutation_id
        await route.abort('failed')
        return
      }
      await route.continue()
    })
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    const synced = await waitForStatus(page, /\bSynced$/, 45_000)
    await page.unroute(serverFunction)
    record(
      'Reconnect on the timesheet drains the queue',
      synced.ok && page.url().includes('/app/timesheet'),
      synced.last,
    )

    const entries = await db.query<{
      description: string
      project_id: string
      task_id: string | null
      tag_id: string
      client_mutation_id: string
      started_at: Date
      ended_at: Date
    }>(
      `select e.description, e.project_id, e.task_id, e.client_mutation_id, e.started_at, e.ended_at, t.tag_id
         from time_entries e left join time_entry_tags t on t.time_entry_id = e.id
        where e.workspace_member_id = $1 and e.client_mutation_id is not null
        order by e.description`,
      [memberId],
    )
    const manual = entries.rows.find(
      (entry) => entry.description === 'Offline manual entry',
    )
    record(
      'Exactly one server row per capture with timestamps and cached selections',
      entries.rows.length === 2 &&
        !!manual &&
        entries.rows.some(
          (entry) =>
            entry.description === 'Offline site visit' &&
            entry.task_id === id('task'),
        ) &&
        entries.rows.every(
          (entry) =>
            entry.project_id === id('p') &&
            entry.tag_id === id('t') &&
            entry.ended_at > entry.started_at,
        ),
      JSON.stringify(entries.rows),
    )
    record(
      'Lost response retries the same mutation identity',
      committedMutationId !== undefined &&
        committedMutationId === manual?.client_mutation_id &&
        manualRequests.length >= 2 &&
        manualRequests.every((body) =>
          body.includes(committedMutationId ?? ''),
        ),
      `${manualRequests.length} attempts`,
    )

    await page.goto('/app/time-tracker')
    await page.waitForLoadState('networkidle')
    await setOffline(true)
    await captureTimer(page, 'Offline review timer', 'E2E Review Project')
    await captureManual(page, 'Offline unrelated entry', 'E2E Project')
    await db.query(
      'update projects set archived = true where id = $1 and workspace_id = $2',
      [id('review'), workspaceId],
    )
    await setOffline(false)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    const reviewStatus = await waitForStatus(
      page,
      /1 pending.*1 need review/i,
      45_000,
    )
    await page
      .getByRole('button', { name: /Open sync details/ })
      .filter({ visible: true })
      .first()
      .click()
    const review = page.getByRole('dialog')
    const rejectedStart = review
      .getByRole('listitem')
      .filter({ hasText: 'Offline review timer' })
      .filter({
        hasText: 'Selected project is not available in this workspace.',
      })
    await rejectedStart.waitFor()
    const heldStop = rejectedStart.getByText(/^Timer stop on hold/)
    await heldStop.waitFor()
    const reviewMutationId = (
      await rejectedStart.getByText(/^Support ID:/).textContent()
    )
      ?.replace('Support ID:', '')
      .trim()
    const unrelated = await db.query(
      'select id from time_entries where workspace_member_id = $1 and description = $2',
      [memberId, 'Offline unrelated entry'],
    )
    record(
      'Rejected start is reviewable, stop remains queued, and unrelated capture syncs',
      reviewStatus.ok && unrelated.rowCount === 1,
      `${reviewStatus.last}; unrelated rows: ${unrelated.rowCount}`,
    )
    await rejectedStart
      .getByRole('button', { name: 'Discard', exact: true })
      .click()
    record(
      'Discard asks for confirmation',
      await review
        .getByText('Discard permanently? These hours will not reach payroll.')
        .isVisible(),
    )
    await rejectedStart
      .getByRole('button', { name: 'Keep', exact: true })
      .click()
    await db.query(
      'update projects set archived = false where id = $1 and workspace_id = $2',
      [id('review'), workspaceId],
    )
    await rejectedStart
      .getByRole('button', { name: 'Retry', exact: true })
      .click()
    const retried = await waitForStatus(page, /\bSynced$/, 45_000)
    const recovered = await db.query<{ client_mutation_id: string }>(
      'select client_mutation_id from time_entries where workspace_member_id = $1 and description = $2 and ended_at is not null',
      [memberId, 'Offline review timer'],
    )
    record(
      'Retry syncs the rejected start and its held stop',
      retried.ok &&
        recovered.rowCount === 1 &&
        recovered.rows[0]?.client_mutation_id === reviewMutationId,
      retried.last,
    )
    await page.goto('/app/time-tracker')
    await page.waitForLoadState('networkidle')
    await setOffline(true)
    await captureManual(page, 'Offline discard entry', 'E2E Review Project')
    await db.query(
      'update projects set archived = true where id = $1 and workspace_id = $2',
      [id('review'), workspaceId],
    )
    await setOffline(false)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await waitForStatus(page, /review/i, 45_000)
    await page
      .getByRole('button', { name: /Open sync details/ })
      .filter({ visible: true })
      .first()
      .click()
    const discardedItem = review
      .getByRole('listitem')
      .filter({ hasText: 'Offline discard entry' })
    await discardedItem
      .getByRole('button', { name: 'Discard', exact: true })
      .click()
    await discardedItem
      .getByRole('button', { name: 'Yes, discard', exact: true })
      .click()
    await discardedItem.waitFor({ state: 'hidden' })
    const discardedRows = await db.query(
      'select id from time_entries where workspace_member_id = $1 and description = $2',
      [memberId, 'Offline discard entry'],
    )
    record(
      'Confirmed discard removes the review item without sending it',
      discardedRows.rowCount === 0,
    )

    await page.goto('/app/time-tracker')
    await captureTimer(page, 'Online smoke timer', 'E2E Project')
    await acceptOverlapIfShown(page)
    await captureManual(page, 'Online smoke manual', 'E2E Project')
    await acceptOverlapIfShown(page)
    await visibleText(page, 'Online smoke manual')
    await page.goto('/app/timesheet')
    const onlineRows = await db.query<{ client_mutation_id: string | null }>(
      `select client_mutation_id from time_entries
       where workspace_member_id = $1 and description in ('Online smoke timer', 'Online smoke manual') and ended_at is not null`,
      [memberId],
    )
    record(
      'Online timer and manual capture do not create offline mutations',
      onlineRows.rows.length === 2 &&
        onlineRows.rows.every((row) => row.client_mutation_id === null),
    )

    await page.goto('/app/time-tracker')
    await page.waitForLoadState('networkidle')
    await setOffline(true)
    await page.evaluate(() => {
      const originalPut = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === 'queue')
          throw new DOMException(
            'Synthetic queue failure',
            'QuotaExceededError',
          )
        return originalPut.call(this, value, key)
      }
      window.addEventListener(
        'tim19-restore-queue-write',
        () => {
          IDBObjectStore.prototype.put = originalPut
        },
        { once: true },
      )
    })
    await captureManual(page, 'Offline sign-out entry', 'E2E Project')
    const saveError = page.getByRole('alertdialog')
    await saveError.getByRole('button', { name: 'Try again' }).waitFor()
    record(
      'A queue write failure keeps the manual draft and offers recovery',
      (await saveError
        .getByRole('button', { name: 'Close' })
        .first()
        .isVisible()) &&
        (await page
          .getByPlaceholder('Task description', { exact: true })
          .first()
          .inputValue()) === 'Offline sign-out entry',
    )
    await page.evaluate(() =>
      window.dispatchEvent(new Event('tim19-restore-queue-write')),
    )
    await saveError.getByRole('button', { name: 'Try again' }).click()
    const signOutPending = await waitForStatus(page, /1 pending/, 10_000)
    await page.getByRole('button', { name: 'Sign out', exact: true }).click()
    const warning = page.getByRole('alertdialog')
    await warning.getByText(/1 change has not reached the server/).waitFor()
    const downloadPromise = page.waitForEvent('download')
    await warning.getByRole('button', { name: 'Export', exact: true }).click()
    const download = await downloadPromise
    record(
      'Sign-out warns about pending work and offers a JSON export',
      signOutPending.ok && download.suggestedFilename().endsWith('.json'),
    )
    await warning
      .getByRole('button', { name: 'Sign out anyway', exact: true })
      .click()
    await page.waitForURL(/\/auth/)
    await page.goto('/app/time-tracker')
    const signOutGate = await visibleText(page, 'Sign in to keep tracking')
    const previousData = await page.evaluate(async () => ({
      hasDatabase: (await indexedDB.databases()).some(
        ({ name }) => name === 'trackly-offline',
      ),
      hasKeys: [localStorage, sessionStorage].some((storage) =>
        Object.keys(storage).some((key) =>
          /^(trackly-offline-|offline-queue:|pending-stopped-entries:)/.test(
            key,
          ),
        ),
      ),
    }))
    const afterSignOut = (await page.locator('body').innerText()).slice(0, 500)
    const trackerStillVisible = await page
      .getByPlaceholder('What are you working on?')
      .filter({ visible: true })
      .first()
      .isVisible()
    record(
      'Sign-out wipes the offline data and denies access on reload',
      !previousData.hasDatabase &&
        !previousData.hasKeys &&
        signOutGate &&
        !trackerStillVisible &&
        !afterSignOut.includes(email),
      JSON.stringify({ ...previousData, trackerStillVisible, afterSignOut }),
    )

    await setOffline(false)
    await page.goto('/app/time-tracker?offline-shell=1')
    await page.waitForURL(/\/auth/)
    const secondSignUp = await context.request.post('/api/auth/sign-up/email', {
      headers: { Origin: baseURL },
      data: {
        email: `offline-e2e-second+${stamp}@tickr-offline-test.dev`,
        password: `Offline-${stamp}-pw`,
        name: 'Second Offline E2E',
      },
    })
    if (!secondSignUp.ok())
      throw new Error(`Second sign-up failed: ${secondSignUp.status()}`)
    await page.goto('/onboarding')
    await page.waitForLoadState('networkidle')
    await page.getByRole('button', { name: /Create a workspace/ }).click()
    await page.getByPlaceholder('Acme Inc.').fill(`Second Offline E2E ${stamp}`)
    await page.getByRole('button', { name: 'Create workspace' }).click()
    await page.waitForURL(/\/app\//)
    await page.goto('/app/time-tracker')
    const secondSynced = await waitForStatus(page, /\bSynced$/, 10_000)
    const leaked = await db.query(
      'select id from time_entries where description = $1 and workspace_member_id = $2',
      ['Offline sign-out entry', memberId],
    )
    record(
      'Second account opens a clean tracker without replaying the signed-out account',
      secondSynced.ok &&
        !(await page
          .getByText('Offline sign-out entry', { exact: true })
          .isVisible()) &&
        leaked.rowCount === 0,
      secondSynced.last,
    )

    await setOffline(true)
    await page.clock.setFixedTime(
      new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
    )
    await page.reload()
    const expiredCopy = page.getByText(/You have been offline for more than/)
    record(
      'Expired snapshot shows the offline sign-in gate',
      await expiredCopy.waitFor().then(
        () => true,
        () => false,
      ),
    )
    await page.clock.setFixedTime(new Date())
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('trackly-offline')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const database = open.result
          const transaction = database.transaction('cache', 'readwrite')
          const store = transaction.objectStore('cache')
          const keys = store.getAllKeys()
          keys.onsuccess = () => {
            for (const key of keys.result) {
              if (String(key).endsWith('|snapshot')) store.delete(key)
            }
          }
          transaction.oncomplete = () => {
            database.close()
            resolve()
          }
          transaction.onabort = () => {
            database.close()
            reject(transaction.error)
          }
        }
      })
    })
    await page.reload()
    const missingCopy = page.getByText(
      /This device has not opened Trackly online recently/,
    )
    record(
      'Missing snapshot shows the offline sign-in gate',
      await missingCopy.waitFor().then(
        () => true,
        () => false,
      ),
    )

    await setOffline(false)
    await page.goto('/app/time-tracker')
    await page.waitForLoadState('networkidle')
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js?tim19-update=1')
      await new Promise<void>((resolve) => {
        void navigator.locks.request('trackly-offline-replay', () => {
          resolve()
          return new Promise<void>((release) => {
            window.addEventListener(
              'tim19-release-replay-lock',
              () => release(),
              { once: true },
            )
          })
        })
      })
    })
    const initialWorker = await page.evaluate(
      () => navigator.serviceWorker.controller?.scriptURL,
    )
    await page.getByRole('button', { name: 'Update', exact: true }).click()
    await page.waitForTimeout(1500)
    const waitedForReplay = await page.evaluate(
      async (initial) =>
        navigator.serviceWorker.controller?.scriptURL === initial &&
        (await navigator.locks.query()).pending?.some(
          (lock) => lock.name === 'trackly-offline-replay',
        ),
      initialWorker,
    )
    await page.evaluate(() =>
      window.dispatchEvent(new Event('tim19-release-replay-lock')),
    )
    await page.waitForFunction(() =>
      navigator.serviceWorker.controller?.scriptURL.includes('tim19-update=1'),
    )
    record(
      'Service worker update waits for the replay lock before activation',
      waitedForReplay === true,
    )
  } finally {
    await browser.close()
    await db.end()
  }

  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exitCode = failed.length ? 1 : 0
}

void main().catch((err: unknown) => {
  console.error(err)
  process.exitCode = 1
})
