import { createServerFn } from '@tanstack/react-start'

import { clientRelatedSchema } from './detail-schemas'

export const getClientRelatedFn = createServerFn({ method: 'GET' })
  .inputValidator((input) => clientRelatedSchema.parse(input))
  .handler(async ({ data }) => {
    const { getClientRelated } = await import('./client-related.server')
    return getClientRelated(data)
  })
