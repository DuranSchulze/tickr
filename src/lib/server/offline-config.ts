import { createServerFn } from '@tanstack/react-start'

import type { OfflineConfig } from '#/lib/time-tracker/offline-config'

export const getOfflineConfigFn = createServerFn({ method: 'GET' }).handler(
  async (): Promise<OfflineConfig> => {
    const { readOfflineConfig } = await import('./offline-config.server')
    return readOfflineConfig()
  },
)
