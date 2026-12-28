import { z } from 'zod'
import { db } from '#/db'
import { clients } from '#/db/schema'
import { and, eq, ilike, inArray } from 'drizzle-orm'
import { requireWorkspaceAccess } from '../../workspace-access.server'
import { assertCanManageCatalogs } from '../shared/role-gates.server'
import { createAuditLog } from '../audit/audit-logger.server'
import { toFiniteRate } from '#/lib/time-tracker/billing'
import type {
  createClientSchema,
  idSchema,
  updateClientSchema,
} from '../shared/schemas'

export async function createClient(data: z.infer<typeof createClientSchema>) {
  const access = await requireWorkspaceAccess()
  assertCanManageCatalogs(access)

  const [existing] = await db
    .select()
    .from(clients)
    .where(
      and(
        eq(clients.workspaceId, access.workspace.id),
        ilike(clients.name, data.name),
      ),
    )
    .limit(1)
  if (existing) throw new Error(`A client named "${data.name}" already exists.`)

  const [created] = await db
    .insert(clients)
    .values({
      workspaceId: access.workspace.id,
      name: data.name,
      clientStatus: data.clientStatus ?? 'ACTIVE',
      defaultBillableRate:
        data.defaultBillableRate == null
          ? null
          : String(toFiniteRate(data.defaultBillableRate)),
    })
    .returning()

  void createAuditLog({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    actorEmail: access.user.email,
    action: 'CLIENT_CREATE',
    targetType: 'client',
    targetId: created.id,
    details:
      data.defaultBillableRate == null
        ? data.name
        : `${data.name}: default rate ${data.defaultBillableRate}`,
  })
}

export async function updateClient(data: z.infer<typeof updateClientSchema>) {
  const access = await requireWorkspaceAccess()
  assertCanManageCatalogs(access)

  await db
    .update(clients)
    .set({
      name: data.name,
      clientStatus: data.clientStatus,
      defaultBillableRate:
        data.defaultBillableRate == null
          ? null
          : String(toFiniteRate(data.defaultBillableRate)),
    })
    .where(
      and(
        eq(clients.id, data.id),
        eq(clients.workspaceId, access.workspace.id),
      ),
    )

  void createAuditLog({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    actorEmail: access.user.email,
    action: 'CLIENT_EDIT',
    targetType: 'client',
    targetId: data.id,
    details:
      data.defaultBillableRate == null
        ? data.name
        : `${data.name}: default rate ${data.defaultBillableRate}`,
  })
}

const bulkIdsSchema = z.object({ ids: z.array(z.string()).min(1) })

async function setClientStatus(
  selection: z.infer<typeof idSchema> | z.infer<typeof bulkIdsSchema>,
  clientStatus: (typeof clients.$inferSelect)['clientStatus'],
  action: 'CLIENT_ARCHIVE' | 'CLIENT_ACTIVATE' | 'CLIENT_SUSPEND',
) {
  const access = await requireWorkspaceAccess()
  assertCanManageCatalogs(access)
  const ids = 'ids' in selection ? selection.ids : [selection.id]
  const updated = await db
    .update(clients)
    .set({ clientStatus })
    .where(
      and(
        inArray(clients.id, ids),
        eq(clients.workspaceId, access.workspace.id),
      ),
    )
    .returning({ id: clients.id, name: clients.name })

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
      targetType: 'client',
      targetId: row.id,
      details: row.name,
    })
  }
}

export function bulkArchiveClients(data: z.infer<typeof bulkIdsSchema>) {
  return setClientStatus(data, 'INACTIVE', 'CLIENT_ARCHIVE')
}

export function archiveClient(data: z.infer<typeof idSchema>) {
  return setClientStatus(data, 'INACTIVE', 'CLIENT_ARCHIVE')
}

export function bulkActivateClients(data: z.infer<typeof bulkIdsSchema>) {
  return setClientStatus(data, 'ACTIVE', 'CLIENT_ACTIVATE')
}

export function activateClient(data: z.infer<typeof idSchema>) {
  return setClientStatus(data, 'ACTIVE', 'CLIENT_ACTIVATE')
}

export function bulkSuspendClients(data: z.infer<typeof bulkIdsSchema>) {
  return setClientStatus(data, 'SUSPENDED', 'CLIENT_SUSPEND')
}

export function suspendClient(data: z.infer<typeof idSchema>) {
  return setClientStatus(data, 'SUSPENDED', 'CLIENT_SUSPEND')
}
