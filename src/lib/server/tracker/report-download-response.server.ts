import '@tanstack/react-start/server-only'

const privateHeaders = { 'Cache-Control': 'private, no-store' }

export function unavailableReport(status: 401 | 404 = 404) {
  return new Response('Report unavailable.', {
    status,
    headers: privateHeaders,
  })
}

export function reportPreparationFailed() {
  return new Response('Could not prepare this report. Please try again.', {
    status: 503,
    headers: privateHeaders,
  })
}

export function reportAttachment(
  content: ArrayBuffer | Uint8Array,
  format: 'pdf' | 'xlsx',
  filename: string,
) {
  return new Response(new Uint8Array(content), {
    headers: {
      ...privateHeaders,
      'Content-Type':
        format === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
}
