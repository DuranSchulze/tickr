import {
  reportPreparationFailed,
  unavailableReport,
} from '#/lib/server/tracker/report-download-response.server'
import { createFileRoute } from '@tanstack/react-router'
import {
  weeklyDepartmentReportFormat,
  weeklyDepartmentReportId,
} from '#/lib/time-tracker/weekly-department-report'

export const Route = createFileRoute(
  '/api/reports/weekly-department/$reportId/$format',
)({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const id = weeklyDepartmentReportId.safeParse(params.reportId)
        const format = weeklyDepartmentReportFormat.safeParse(params.format)
        if (!id.success || !format.success) return unavailableReport()
        const { prepareDepartmentReportDownload } =
          await import('#/lib/server/tracker/weekly-department-download.server')
        try {
          return await prepareDepartmentReportDownload(id.data, format.data)
        } catch {
          return reportPreparationFailed()
        }
      },
    },
  },
})
