import { z } from 'zod'
import { db } from '#/db'
import { tags } from '#/db/schema'
import { and, eq, ilike, inArray } from 'drizzle-orm'
import { requireWorkspaceAccess } from '../../workspace-access.server'
import { assertCanManageCatalogs } from '../shared/role-gates.server'
import { createAuditLog } from '../audit/audit-logger.server'
import type {
  createTagSchema,
  idSchema,
  updateTagSchema,
} from '../shared/schemas'

export async function createTag(data: z.infer<typeof createTagSchema>) {
  const access = await requireWorkspaceAccess()
  assertCanManageCatalogs(access)

  const [existing] = await db
    .select()
    .from(tags)
    .where(
      and(
        eq(tags.workspaceId, access.workspace.id),
        ilike(tags.name, data.name),
      ),
    )
    .limit(1)
  if (existing) throw new Error(`A tag named "${data.name}" already exists.`)

  const [created] = await db
    .insert(tags)
    .values({
      workspaceId: access.workspace.id,
      name: data.name,
      color: data.color,
    })
    .returning()

  void createAuditLog({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    actorEmail: access.user.email,
    action: 'TAG_CREATE',
    targetType: 'tag',
    targetId: created.id,
    details: data.name,
  })
}

export async function updateTag(data: z.infer<typeof updateTagSchema>) {
  const access = await requireWorkspaceAccess()
  assertCanManageCatalogs(access)

  await db
    .update(tags)
    .set({ name: data.name, color: data.color })
    .where(and(eq(tags.id, data.id), eq(tags.workspaceId, access.workspace.id)))

  void createAuditLog({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    actorEmail: access.user.email,
    action: 'TAG_EDIT',
    targetType: 'tag',
    targetId: data.id,
    details: data.name,
  })
}

const bulkIdsSchema = z.object({ ids: z.array(z.string()).min(1) })

async function setTagStatus(
  selection: z.infer<typeof idSchema> | z.infer<typeof bulkIdsSchema>,
  archived: (typeof tags.$inferSelect)['archived'],
  action: 'TAG_ARCHIVE' | 'TAG_ACTIVATE',
) {
  const access = await requireWorkspaceAccess()
  assertCanManageCatalogs(access)
  const ids = 'ids' in selection ? selection.ids : [selection.id]
  const updated = await db
    .update(tags)
    .set({ archived })
    .where(
      and(inArray(tags.id, ids), eq(tags.workspaceId, access.workspace.id)),
    )
    .returning({ id: tags.id, name: tags.name })

  const audited =
    'id' in selection
      ? [{ id: selection.id, name: updated[0]?.name ?? null }]
      : updated

  for (const row of audited) {
    void createAuditLog({
      workspaceId: access.workspace.id,
      actorId: access.user.id,
      actorEmail: access.user.email,
      action,
      targetType: 'tag',
      targetId: row.id,
      details: row.name,
    })
  }
}

export function bulkArchiveTags(data: z.infer<typeof bulkIdsSchema>) {
  return setTagStatus(data, true, 'TAG_ARCHIVE')
}

export function archiveTag(data: z.infer<typeof idSchema>) {
  return setTagStatus(data, true, 'TAG_ARCHIVE')
}

export function bulkActivateTags(data: z.infer<typeof bulkIdsSchema>) {
  return setTagStatus(data, false, 'TAG_ACTIVATE')
}

export function activateTag(data: z.infer<typeof idSchema>) {
  return setTagStatus(data, false, 'TAG_ACTIVATE')
}
