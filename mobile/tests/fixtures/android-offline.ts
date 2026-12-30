import {
  getLastOfflineOwner,
  setLastOfflineOwner,
} from '../../../src/lib/time-tracker/offline-config'
import { saveAppSnapshot } from '../../../src/lib/time-tracker/offline-cache'
import {
  deleteOwnerData,
  readRecords,
} from '../../../src/lib/time-tracker/offline-db'
import { enqueueOfflineMutation } from '../../../src/lib/time-tracker/offline-queue'
import {
  hydrateOwner,
  ownerKey,
} from '../../../src/lib/time-tracker/offline-store'
import {
  clearSignOutPending,
  isSignOutPending,
  markSignOutPending,
  wipeLocalData,
} from '../../../src/lib/time-tracker/offline-wipe'

const queueMember = '__android_m1_qa'
const signOutMember = '__android_local_signout_qa'
const legacyId = 'c13460a7-205a-4c7f-8ebe-a614b2bab112'
const payload = {
  description: 'M1 synthetic offline entry',
  projectId: 'synthetic',
  taskId: null,
  tagIds: [],
  billable: false,
  startedAt: '2026-11-05T00:00:00.000Z',
  endedAt: '2026-11-05T01:00:00.000Z',
  durationSeconds: 3600,
  notes: '',
}

async function enqueue(memberId: string) {
  await enqueueOfflineMutation(memberId, memberId, {
    type: 'createManualEntry',
    optimisticId: 'qa-new',
    payload,
  })
}

export async function primeQueue() {
  const owner = ownerKey(queueMember, queueMember)
  await deleteOwnerData(owner)
  const legacyKey = `offline-queue:${owner}`
  localStorage.setItem(
    legacyKey,
    JSON.stringify([
      {
        id: legacyId,
        type: 'createManualEntry',
        optimisticId: 'qa-legacy',
        payload,
      },
    ]),
  )
  const { queue } = await hydrateOwner(owner)
  if (queue[0]?.id !== legacyId || localStorage.getItem(legacyKey)) {
    throw new Error('Legacy queue did not migrate')
  }
  await enqueue(queueMember)
}

export async function restoreQueue() {
  const owner = ownerKey(queueMember, queueMember)
  const { queue } = await hydrateOwner(owner)
  try {
    if (
      queue.length !== 2 ||
      queue[0].id !== legacyId ||
      !('optimisticId' in queue[1]) ||
      queue[1].optimisticId !== 'qa-new' ||
      queue.some(
        (item) =>
          item.type !== 'createManualEntry' ||
          item.payload.description !== payload.description ||
          item.payload.durationSeconds !== payload.durationSeconds,
      )
    ) {
      throw new Error('Encrypted queue entries did not survive process death')
    }
  } finally {
    await deleteOwnerData(owner)
  }
}

async function assertSignedOut() {
  const owner = ownerKey(signOutMember, signOutMember)
  const { queue } = await hydrateOwner(owner)
  const { records } = await readRecords(owner, 'cache')
  if (
    !isSignOutPending() ||
    getLastOfflineOwner() ||
    queue.length ||
    records.length
  ) {
    throw new Error(
      'Local sign-out did not clear offline data and retain the marker',
    )
  }
}

export async function primeSignOut() {
  if (navigator.onLine)
    throw new Error('QA requires Android connectivity disabled')
  await wipeLocalData()
  clearSignOutPending()
  const owner = ownerKey(signOutMember, signOutMember)
  setLastOfflineOwner(owner)
  await hydrateOwner(owner)
  await enqueue(signOutMember)
  await saveAppSnapshot(owner, 'android-test-user', {
    workspace: { id: signOutMember },
  })
  markSignOutPending()
  await wipeLocalData()
  await assertSignedOut()
}

export async function restoreSignOut() {
  if (navigator.onLine)
    throw new Error('QA requires Android connectivity disabled')
  try {
    await assertSignedOut()
  } finally {
    clearSignOutPending()
    await wipeLocalData()
  }
}
