/**
 * Backfill `leaderboard_member_daily` from `time_entries` (TIM-1).
 *
 * Idempotent: each workspace's rows are rebuilt from scratch, so running it
 * twice yields identical rows. Only the new leaderboard table is written;
 * `time_entries` and every other table are read-only here.
 *
 *   pnpm db:backfill-leaderboard              # dry run: counts only
 *   pnpm db:backfill-leaderboard:apply        # rebuild every workspace
 *   ... --apply --workspace <id>              # rebuild one workspace
 */
import { db } from '#/db'
import { leaderboardMemberDaily, workspaces } from '#/db/schema'
import { count, eq } from 'drizzle-orm'
import { rebuildWorkspaceLeaderboardDays } from '#/lib/server/tracker/leaderboard-rollups.server'

const apply = process.argv.includes('--apply')
const workspaceFlag = process.argv.indexOf('--workspace')
const onlyWorkspace =
  workspaceFlag >= 0 ? process.argv[workspaceFlag + 1] : undefined

async function main() {
  const targets = await db
    .select({ id: workspaces.id, name: workspaces.name })
    .from(workspaces)
    .where(onlyWorkspace ? eq(workspaces.id, onlyWorkspace) : undefined)

  console.log(
    `${apply ? 'Rebuilding' : 'Dry run for'} ${targets.length} workspace(s).`,
  )
  let total = 0
  for (const workspace of targets) {
    if (!apply) {
      const [existing] = await db
        .select({ rows: count() })
        .from(leaderboardMemberDaily)
        .where(eq(leaderboardMemberDaily.workspaceId, workspace.id))
      console.log(`  ${workspace.id}: ${existing.rows} existing row(s)`)
      continue
    }
    const { rows } = await rebuildWorkspaceLeaderboardDays(workspace.id)
    total += rows
    console.log(`  ${workspace.id}: ${rows} local-day row(s)`)
  }
  if (apply) console.log(`Done: ${total} row(s) written.`)
  else console.log('No changes made. Re-run with --apply to rebuild.')
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
