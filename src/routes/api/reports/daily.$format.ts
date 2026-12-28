import {
  reportPreparationFailed,
  unavailableReport,
} from '#/lib/server/tracker/report-download-response.server'
import { createFileRoute } from '@tanstack/react-router'
import {
  dailyReportFormat,
  dailyReportToken,
} from '#/lib/time-tracker/daily-report-link'

export const Route = createFileRoute('/api/reports/daily/$format')({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const format = dailyReportFormat.safeParse(params.format)
        const token = dailyReportToken.safeParse(
          new URL(request.url).searchParams.get('t'),
        )
        if (!format.success || !token.success) {
          return unavailableReport()
        }
        const { prepareDailyReportDownload } =
          await import('#/lib/server/tracker/daily-report-access.server')
        try {
          return await prepareDailyReportDownload(token.data, format.data)
        } catch {
          return reportPreparationFailed()
        }
      },
    },
  },
})
