import { dateTimeLocalValue } from '#/lib/time-tracker/dates'

export type DraftEntry = {
  description: string
  clientId: string
  projectId: string
  taskId: string
  tagIds: string[]
  billable: boolean
  /** 25% overtime label. Undefined means the editor doesn't know the value. */
  overtime25?: boolean
  startedAt: string
  endedAt: string
  notes: string
}

export function singleTagIds(tagIds: string[]) {
  return tagIds.filter(Boolean).slice(0, 1)
}

export function emptyDraft(
  clientId = '',
  projectId = '',
  tagId = '',
): DraftEntry {
  const start = new Date()
  start.setMinutes(0, 0, 0)
  const end = new Date(start)
  end.setHours(start.getHours() + 1)

  return {
    description: '',
    clientId,
    projectId,
    taskId: '',
    tagIds: singleTagIds(tagId ? [tagId] : []),
    billable: false,
    overtime25: false,
    startedAt: dateTimeLocalValue(start),
    endedAt: dateTimeLocalValue(end),
    notes: '',
  }
}

export function calculateManualSeconds(d: DraftEntry) {
  return Math.max(
    0,
    Math.floor(
      (new Date(d.endedAt).getTime() - new Date(d.startedAt).getTime()) / 1000,
    ),
  )
}

export function toEntryPayload(d: DraftEntry) {
  return {
    description: d.description.trim(),
    projectId: d.projectId,
    taskId: d.taskId || null,
    tagIds: singleTagIds(d.tagIds),
    billable: d.billable,
    overtime25: d.overtime25,
    startedAt: new Date(d.startedAt).toISOString(),
    endedAt: new Date(d.endedAt).toISOString(),
    durationSeconds: calculateManualSeconds(d),
    notes: d.notes.trim(),
  }
}
