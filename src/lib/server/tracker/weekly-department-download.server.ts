import {
  unavailableReport,
  reportAttachment,
} from './report-download-response.server'
import '@tanstack/react-start/server-only'
import {
  buildWeeklyDepartmentExcel,
  buildWeeklyDepartmentPdf,
  weeklyDepartmentReportFilename,
} from '#/lib/time-tracker/weekly-department-report-export'
import type { WeeklyDepartmentReportFormat } from '#/lib/time-tracker/weekly-department-report'
import {
  buildDepartmentReport,
  departmentReportRoster,
  getAccessibleDepartmentReport,
} from './weekly-department-report.server'
import { getHolidaysForRange } from '../holidays.server'

export async function prepareDepartmentReportDownload(
  id: string,
  format: WeeklyDepartmentReportFormat,
) {
  const availability = await getAccessibleDepartmentReport(id)
  if (availability.status !== 'available') {
    return unavailableReport()
  }
  const scope = availability.report
  const rows = await buildDepartmentReport(scope)
  if (!rows) throw new Error('Could not load department report data')
  const holidays = await getHolidaysForRange(scope.week_start, scope.week_end)
  const content =
    format === 'pdf'
      ? await buildWeeklyDepartmentPdf(scope, rows, holidays)
      : await buildWeeklyDepartmentExcel(scope, rows, holidays)
  const stillAvailable = await getAccessibleDepartmentReport(
    id,
    departmentReportRoster(rows),
  )
  if (stillAvailable.status !== 'available') {
    return unavailableReport()
  }
  return reportAttachment(
    content,
    format,
    weeklyDepartmentReportFilename(scope, format),
  )
}
