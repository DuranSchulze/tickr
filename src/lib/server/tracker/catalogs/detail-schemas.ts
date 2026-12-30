import { z } from 'zod'

const catalogCursor = z
  .object({ name: z.string().max(200), id: z.string().min(1).max(30) })
  .optional()

export const clientRelatedSchema = z.object({
  clientId: z.string().min(1).max(30),
  kind: z.enum(['projects', 'tasks', 'tags']),
  cursor: catalogCursor,
})

export const projectDetailSchema = z.object({
  projectId: z.string().min(1).max(30),
})
export const projectTasksPageSchema = projectDetailSchema.extend({
  cursor: catalogCursor,
})
