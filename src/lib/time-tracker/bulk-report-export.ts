import type { BulkReport } from '#/lib/server/tracker/bulk-report.server'
import {
  buildCsv,
  downloadTextFile,
  formatDecimalHours,
  formatDecimalRate,
  formatHms,
  formatMoney,
} from './export-utils'
import { formatManualEntryIndicator } from './entry-source'

type GroupedReportExportOptions = {
  title?: string
  subtitle?: string
  filenamePrefix?: string
  orientation?: 'portrait' | 'landscape'
}

// Formatter construction is expensive and these run four times per export row;
// cache one instance per timezone (they are immutable and deterministic).
const reportTimeFormatters = new Map<string, Intl.DateTimeFormat>()
const reportDateFormatters = new Map<string, Intl.DateTimeFormat>()

function getReportTimeFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = reportTimeFormatters.get(timeZone)
  if (cached) return cached

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
  reportTimeFormatters.set(timeZone, formatter)
  return formatter
}

function getReportDateFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = reportDateFormatters.get(timeZone)
  if (cached) return cached

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  reportDateFormatters.set(timeZone, formatter)
  return formatter
}

function formatReportTime(value: string, timeZone: string): string {
  return getReportTimeFormatter(timeZone).format(new Date(value))
}

function formatReportDate(value: string, timeZone: string): string {
  return getReportDateFormatter(timeZone).format(new Date(value))
}

function reportFilename(
  report: BulkReport,
  ext: string,
  filenamePrefix = 'time-billing-report',
): string {
  const safeScope =
    report.scopeLabel
      .replace(/[^a-z0-9]+/gi, '-')
      .toLowerCase()
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'selected-entries'
  const generatedDate = new Date().toISOString().slice(0, 10)
  return `${filenamePrefix}-${safeScope}-${report.startDate}-to-${report.endDate}-generated-${generatedDate}.${ext}`
}

function reportTitle(options: GroupedReportExportOptions) {
  return options.title ?? 'Time & Billing Detail Report'
}

function reportSubtitle(options: GroupedReportExportOptions) {
  return (
    options.subtitle ??
    'Detailed time entries with project, client, task, tags, billable status, rates, and computed amounts.'
  )
}

function generatedDateLabel() {
  return new Date().toISOString().slice(0, 10)
}

function scopeLabel(report: BulkReport) {
  return report.scopeLabel || 'Selected time entries'
}

function breakdownLabel(report: BulkReport) {
  const count = report.groups.length
  return count === 1 ? '1 member/group' : `${count} members/groups`
}

function summaryRows(report: BulkReport): [string, string][] {
  const s = report.summary
  return [
    ['Tracked time', formatHms(s.totalSeconds)],
    ['Actual time', formatHms(s.actualSeconds)],
    ['Overlapped time', formatHms(s.overlapSeconds)],
    ['Billable time', formatHms(s.billableSeconds)],
    ['Non-billable time', formatHms(s.nonBillableSeconds)],
    ['Entries', String(s.entryCount)],
    ['Billable amount', formatMoney(s.billableAmount, report.currency)],
  ]
}

/**
 * Daily breakdown (TIM-24): one row per member per calendar day in the range,
 * including weekends and days with no logs, with a Details column explaining
 * holidays, weekends, and empty working days. Kept separate from the entry
 * rows so the entry-level schema stays unchanged.
 */
export const DAILY_BREAKDOWN_HEADER = [
  'Member',
  'Email',
  'Date',
  'Day',
  'Entries',
  'Tracked',
  'Tracked (decimal)',
  'Billable',
  'Billable (decimal)',
  'Details',
] as const

export function buildDailyBreakdownRows(report: BulkReport): string[][] {
  const rows: string[][] = []
  for (const group of report.groups) {
    for (const day of group.days) {
      rows.push([
        group.label,
        group.email,
        day.date,
        day.weekday,
        String(day.entryCount),
        formatHms(day.totalSeconds),
        formatDecimalHours(day.totalSeconds),
        formatHms(day.billableSeconds),
        formatDecimalHours(day.billableSeconds),
        day.details,
      ])
    }
  }
  return rows
}

/**
 * Generates and downloads a grouped report PDF. Detailed reports use
 * landscape so all time and billing columns remain readable.
 */
export async function buildGroupedTimeReportPdf(
  report: BulkReport,
  options: GroupedReportExportOptions = {},
) {
  // jsPDF + autotable are heavy; load them only when a PDF export is actually
  // requested instead of shipping them with every screen that can open the
  // export dialog.
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])
  const orientation = options.orientation ?? 'landscape'
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' })
  const margin = 40
  const pageHeight = doc.internal.pageSize.getHeight()
  const pageWidth = doc.internal.pageSize.getWidth()
  let y = margin

  doc.setFontSize(18)
  doc.setFont('helvetica', 'bold')
  doc.text(reportTitle(options), margin, y)
  y += 16

  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.text(reportSubtitle(options), margin, y, {
    maxWidth: pageWidth - margin * 2,
  })
  y += 16

  doc.setDrawColor(220, 224, 232)
  doc.line(margin, y, pageWidth - margin, y)
  y += 18

  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  const metaColWidth = (pageWidth - margin * 2) / 2
  const writeMeta = (label: string, value: string, x: number, rowY: number) => {
    doc.setFont('helvetica', 'bold')
    doc.text(label, x, rowY)
    doc.setFont('helvetica', 'normal')
    doc.text(value, x + 78, rowY, { maxWidth: metaColWidth - 86 })
  }
  writeMeta('Scope', scopeLabel(report), margin, y)
  writeMeta(
    'Period',
    `${report.startDate} to ${report.endDate}`,
    margin + metaColWidth,
    y,
  )
  y += 14
  writeMeta('Generated', generatedDateLabel(), margin, y)
  writeMeta('Timezone', report.timezone, margin + metaColWidth, y)
  y += 14
  writeMeta('Currency', (report.currency || 'PHP').toUpperCase(), margin, y)
  writeMeta('Breakdown', breakdownLabel(report), margin + metaColWidth, y)
  y += 22

  // Grand totals
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text('Report Summary', margin, y)
  y += 16
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  const totalsLine = summaryRows(report).map(
    ([label, value]) => `${label}: ${value}`,
  )
  const summaryColumnCount = orientation === 'portrait' ? 2 : 4
  const colWidth =
    (doc.internal.pageSize.getWidth() - margin * 2) / summaryColumnCount
  totalsLine.forEach((line, i) => {
    const row = Math.floor(i / summaryColumnCount)
    const col = i % summaryColumnCount
    doc.text(line, margin + col * colWidth, y + row * 14)
  })
  y += orientation === 'portrait' ? 50 : 36

  if (report.groups.length === 0) {
    doc.setFont('helvetica', 'italic')
    doc.text('No time entries match this selection.', margin, y)
    return doc
  }

  for (const group of report.groups) {
    // Keep the group header with at least a couple of rows on the page.
    if (y > pageHeight - 90) {
      doc.addPage()
      y = margin
    }

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.text(group.label, margin, y)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.text(
      `${formatHms(group.subtotal.totalSeconds)} tracked - ${formatHms(group.subtotal.actualSeconds)} actual - ${group.subtotal.entryCount} entries`,
      margin,
      y + 13,
    )
    y += 22

    if (group.entries.length === 0) {
      doc.setFont('helvetica', 'italic')
      doc.text('No time entries in this period.', margin, y)
      doc.setFont('helvetica', 'normal')
      y += 16
    } else {
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [
          [
            'Start Date',
            'Start Time',
            'End Date',
            'End Time',
            'Manual',
            'Project',
            'Client',
            'Task',
            'Tags',
            'Description',
            'Duration',
            'Duration (decimal)',
            'Billable',
            'Rate/hr',
            'Amount',
            '25%',
          ],
        ],
        body: group.entries.map((e) => [
          formatReportDate(e.startedAt, report.timezone),
          formatReportTime(e.startedAt, report.timezone),
          formatReportDate(e.endedAt, report.timezone),
          formatReportTime(e.endedAt, report.timezone),
          formatManualEntryIndicator(e.entrySource),
          e.projectName ?? '',
          e.clientName ?? '',
          e.taskName ?? '',
          e.tagNames.join('; '),
          e.description,
          formatHms(e.durationSeconds),
          formatDecimalHours(e.durationSeconds),
          e.billable ? 'Yes' : 'No',
          e.billable ? formatDecimalRate(e.effectiveRate) : '',
          e.billableAmount === null
            ? ''
            : formatMoney(e.billableAmount, report.currency),
          e.overtime25 ? 'Yes' : 'No',
        ]),
        styles: {
          fontSize: orientation === 'portrait' ? 6.5 : 8,
          cellPadding: 3,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [37, 99, 235],
          textColor: 255,
          fontStyle: 'bold',
        },
        columnStyles: {
          0: { cellWidth: 48 },
          1: { cellWidth: 44 },
          2: { cellWidth: 48 },
          3: { cellWidth: 44 },
          4: { cellWidth: 38, halign: 'center' },
          5: { cellWidth: 54 },
          6: { cellWidth: 54 },
          7: { cellWidth: 49 },
          8: { cellWidth: 45 },
          9: { cellWidth: 'auto' },
          10: { cellWidth: 48, halign: 'right' },
          11: { cellWidth: 45, halign: 'right' },
          12: { cellWidth: 36, halign: 'center' },
          13: { cellWidth: 42, halign: 'right' },
          14: { cellWidth: 58, halign: 'right' },
          15: { cellWidth: 28, halign: 'center' },
        },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
      })

      y = lastTableY(doc) + 18
    }

    if (group.days.length > 0) {
      if (y > pageHeight - 90) {
        doc.addPage()
        y = margin
      }
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(10)
      doc.text(`${group.label} - Daily breakdown`, margin, y)
      doc.setFont('helvetica', 'normal')
      y += 8
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [
          [
            'Date',
            'Day',
            'Entries',
            'Tracked',
            'Tracked (decimal)',
            'Billable',
            'Details',
          ],
        ],
        body: group.days.map((day) => [
          day.date,
          day.weekday,
          String(day.entryCount),
          formatHms(day.totalSeconds),
          formatDecimalHours(day.totalSeconds),
          formatHms(day.billableSeconds),
          day.details,
        ]),
        styles: {
          fontSize: orientation === 'portrait' ? 7 : 8,
          cellPadding: 3,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [71, 85, 105],
          textColor: 255,
          fontStyle: 'bold',
        },
        columnStyles: {
          0: { cellWidth: 62 },
          1: { cellWidth: 62 },
          2: { cellWidth: 44, halign: 'right' },
          3: { cellWidth: 56, halign: 'right' },
          4: { cellWidth: 62, halign: 'right' },
          5: { cellWidth: 56, halign: 'right' },
          6: { cellWidth: 'auto' },
        },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
      })
      y = lastTableY(doc) + 24
    }
  }

  return doc
}

/** jsPDF-autotable records where the last table ended. */
function lastTableY(doc: unknown): number {
  return (doc as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY
}

export async function downloadGroupedTimeReportPdf(
  report: BulkReport,
  options: GroupedReportExportOptions = {},
): Promise<void> {
  const doc = await buildGroupedTimeReportPdf(report, options)
  doc.save(reportFilename(report, 'pdf', options.filenamePrefix))
}

/**
 * Generates and downloads the grouped report as a flat CSV, plus metadata and a
 * grand-total row. Durations are emitted as both exact HH:MM:SS strings and
 * decimal hours.
 */
function buildGroupedTimeReportRows(
  report: BulkReport,
  options: GroupedReportExportOptions = {},
) {
  const currency = (report.currency || 'PHP').toUpperCase()

  const rows: (string | number | null | undefined)[][] = [
    [reportTitle(options)],
    ['Report detail', reportSubtitle(options)],
    ['Scope', scopeLabel(report)],
    ['Period start', report.startDate],
    ['Period end', report.endDate],
    ['Currency', currency],
    ['Timezone', report.timezone],
    ['Generated', generatedDateLabel()],
    ['Breakdown', breakdownLabel(report)],
    [],
    ['Summary'],
    ...summaryRows(report),
    [],
    [
      'Member',
      'Email',
      'Start Date',
      'Start Time',
      'End Date',
      'End Time',
      'Manual',
      'Project',
      'Client',
      'Task',
      'Tags',
      'Description',
      'Duration',
      'Duration (decimal)',
      'Billable',
      'Rate/hr',
      'Amount',
      '25%',
    ],
  ]

  for (const group of report.groups) {
    for (const e of group.entries) {
      rows.push([
        group.label,
        group.email,
        formatReportDate(e.startedAt, report.timezone),
        formatReportTime(e.startedAt, report.timezone),
        formatReportDate(e.endedAt, report.timezone),
        formatReportTime(e.endedAt, report.timezone),
        formatManualEntryIndicator(e.entrySource),
        e.projectName ?? '',
        e.clientName ?? '',
        e.taskName ?? '',
        e.tagNames.join('; '),
        e.description,
        formatHms(e.durationSeconds),
        formatDecimalHours(e.durationSeconds),
        e.billable ? 'Yes' : 'No',
        e.billable ? formatDecimalRate(e.effectiveRate) : '',
        e.billableAmount === null ? '' : e.billableAmount.toFixed(2),
        e.overtime25 ? 'Yes' : 'No',
      ])
    }
  }

  const s = report.summary
  const summaryRow = (
    label: string,
    seconds: number,
    description = '',
    amount = '',
  ): string[] => {
    const row = Array<string>(18).fill('')
    row[0] = label
    row[11] = description
    row[12] = formatHms(seconds)
    row[13] = formatDecimalHours(seconds)
    row[16] = amount
    return row
  }
  rows.push(
    [],
    summaryRow(
      'TOTAL',
      s.totalSeconds,
      `${s.entryCount} entries`,
      s.billableAmount.toFixed(2),
    ),
    summaryRow('ACTUAL', s.actualSeconds),
    summaryRow('OVERLAP', s.overlapSeconds),
  )

  return rows
}

export function buildGroupedTimeReportCsv(
  report: BulkReport,
  options: GroupedReportExportOptions = {},
): string {
  const dailyRows = buildDailyBreakdownRows(report)
  return buildCsv([
    ...buildGroupedTimeReportRows(report, options),
    ...(dailyRows.length > 0
      ? [[], ['Daily Breakdown'], [...DAILY_BREAKDOWN_HEADER], ...dailyRows]
      : []),
  ])
}

export async function buildGroupedTimeReportExcelWorkbook(
  report: BulkReport,
  options: GroupedReportExportOptions = {},
) {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Time Report')
  const rows = buildGroupedTimeReportRows(report, options)
  const headerIndex = rows.findIndex((row) => row[0] === 'Member')
  for (const [index, row] of rows.entries()) {
    const values = row.map((value, column) => {
      // Keep user text as literal strings; only convert known numeric columns.
      if (
        index > headerIndex &&
        [13, 15, 16].includes(column) &&
        typeof value === 'string' &&
        value !== ''
      )
        return Number(value)
      return value ?? ''
    })
    const added = sheet.addRow(values)
    if (index === 0 || index === headerIndex) added.font = { bold: true }
    if (index > headerIndex) {
      for (const column of [14, 16, 17]) added.getCell(column).numFmt = '0.00'
    }
  }
  sheet.columns.forEach((column, index) => {
    column.width = index === 11 ? 48 : index === 1 ? 30 : 20
  })
  sheet.views = [{ state: 'frozen', ySplit: headerIndex + 1 }]
  const entryCount = report.groups.reduce(
    (count, group) => count + group.entries.length,
    0,
  )
  sheet.autoFilter = {
    from: { row: headerIndex + 1, column: 1 },
    to: { row: headerIndex + 1 + entryCount, column: 18 },
  }

  const dailyRows = buildDailyBreakdownRows(report)
  if (dailyRows.length > 0) {
    const daily = workbook.addWorksheet('Daily Breakdown')
    daily.addRow([...DAILY_BREAKDOWN_HEADER]).font = { bold: true }
    for (const row of dailyRows) {
      // Entries and decimal-hour columns are numeric; everything else stays
      // literal text.
      const added = daily.addRow(
        row.map((value, column) =>
          [4, 6, 8].includes(column) ? Number(value) : value,
        ),
      )
      added.getCell(7).numFmt = '0.00'
      added.getCell(9).numFmt = '0.00'
    }
    daily.columns.forEach((column, index) => {
      column.width = index === 9 ? 44 : index === 1 ? 30 : 16
    })
    daily.views = [{ state: 'frozen', ySplit: 1 }]
    daily.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1 + dailyRows.length, column: DAILY_BREAKDOWN_HEADER.length },
    }
  }
  return workbook
}

export async function downloadGroupedTimeReportExcel(
  report: BulkReport,
  options: GroupedReportExportOptions = {},
): Promise<void> {
  const workbook = await buildGroupedTimeReportExcelWorkbook(report, options)
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer())
  const url = URL.createObjectURL(
    new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  )
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = reportFilename(report, 'xlsx', options.filenamePrefix)
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export function downloadGroupedTimeReportCsv(
  report: BulkReport,
  options: GroupedReportExportOptions = {},
): void {
  downloadTextFile(
    buildGroupedTimeReportCsv(report, options),
    reportFilename(report, 'csv', options.filenamePrefix),
    'text/csv;charset=utf-8;',
  )
}

export async function downloadBulkReportPdf(report: BulkReport): Promise<void> {
  await downloadGroupedTimeReportPdf(report, {
    title: 'Workspace Time & Billing Report',
    subtitle:
      'Workspace activity grouped by member with client filters, task detail, rates, and computed billable amounts.',
    filenamePrefix: 'workspace-time-billing-report',
    orientation: 'landscape',
  })
}

export function downloadBulkReportCsv(report: BulkReport): void {
  downloadGroupedTimeReportCsv(report, {
    title: 'Workspace Time & Billing Report',
    subtitle:
      'Workspace activity grouped by member with client filters, task detail, rates, and computed billable amounts.',
    filenamePrefix: 'workspace-time-billing-report',
  })
}
