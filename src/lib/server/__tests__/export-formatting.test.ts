import { describe, expect, it } from 'vitest'
import type { BulkReport } from '#/lib/server/tracker/bulk-report.server'
import {
  buildGroupedTimeReportCsv,
  buildGroupedTimeReportExcelWorkbook,
} from '#/lib/time-tracker/bulk-report-export'
import {
  buildCsv,
  formatDecimalHours,
  formatDecimalRate,
} from '#/lib/time-tracker/export-utils'

function parseCsvRows(csv: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false

  for (let index = 0; index < csv.length; index++) {
    const char = csv[index]
    const next = csv[index + 1]
    if (char === '"' && quoted && next === '"') {
      cell += '"'
      index++
    } else if (char === '"') {
      quoted = !quoted
    } else if (char === ',' && !quoted) {
      row.push(cell)
      cell = ''
    } else if (char === '\r' && next === '\n' && !quoted) {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
      index++
    } else {
      cell += char
    }
  }
  row.push(cell)
  rows.push(row)
  return rows
}

describe('export formatting', () => {
  it('formats hourly rates as two-decimal plain values', () => {
    expect(formatDecimalRate(0)).toBe('0.00')
    expect(formatDecimalRate(10.5)).toBe('10.50')
    expect(formatDecimalRate(1234.567)).toBe('1234.57')
    expect(formatDecimalRate(Number.NaN)).toBe('0.00')
  })

  it('formats durations as decimal hours', () => {
    expect(formatDecimalHours(0)).toBe('0.00')
    expect(formatDecimalHours(210)).toBe('0.06')
    expect(formatDecimalHours(2700)).toBe('0.75')
    expect(formatDecimalHours(5400)).toBe('1.50')
  })

  it('escapes CSV text and neutralizes formula-like values', () => {
    const csv = buildCsv([
      ['Description', 'Tags'],
      ['Hello, "team"\nnext line', '=SUM(A1:A2)'],
      ['@mention', '  +command'],
    ])

    expect(parseCsvRows(csv)).toEqual([
      ['Description', 'Tags'],
      ['Hello, "team"\nnext line', "'=SUM(A1:A2)"],
      ["'@mention", "'  +command"],
    ])
  })

  it('keeps grouped CSV and Excel detail rows aligned with the header', async () => {
    const report: BulkReport = {
      scopeType: 'all',
      scopeLabel: 'All workspace activity',
      startDate: '2026-06-19',
      endDate: '2026-06-19',
      currency: 'PHP',
      timezone: 'Asia/Manila',
      groups: [
        {
          key: 'member-1',
          label: 'Admin, Example',
          email: 'admin@example.com',
          entries: [
            {
              id: 'entry-1',
              date: '2026-06-19',
              startedAt: '2026-06-19T15:30:00.000Z',
              endedAt: '2026-06-19T17:00:00.000Z',
              projectName: 'Project "A"',
              clientName: 'Client, Inc.',
              taskName: 'Payroll review',
              tagNames: ['BP', 'BH'],
              description: '=unsafe\nlong description',
              durationSeconds: 5400,
              entrySource: 'MANUAL',
              billable: true,
              overtime25: false,
              effectiveRate: 150.5,
              billableAmount: 225.75,
            },
            {
              id: 'entry-2',
              date: '2026-06-19',
              startedAt: '2026-06-19T02:00:00.000Z',
              endedAt: '2026-06-19T03:00:00.000Z',
              projectName: null,
              clientName: null,
              taskName: null,
              tagNames: [],
              description: 'Non-billable',
              durationSeconds: 3600,
              entrySource: null,
              billable: false,
              overtime25: true,
              effectiveRate: 999,
              billableAmount: null,
            },
          ],
          days: [],
          subtotal: {
            totalSeconds: 9000,
            actualSeconds: 9000,
            overlapSeconds: 0,
            billableSeconds: 5400,
            billableAmount: 225.75,
            entryCount: 2,
          },
        },
      ],
      holidays: [],
      summary: {
        totalSeconds: 9000,
        actualSeconds: 9000,
        overlapSeconds: 0,
        billableSeconds: 5400,
        nonBillableSeconds: 3600,
        billableAmount: 225.75,
        entryCount: 2,
      },
    }

    const rows = parseCsvRows(buildGroupedTimeReportCsv(report))
    const headerIndex = rows.findIndex((row) => row[0] === 'Member')
    const workbook = await buildGroupedTimeReportExcelWorkbook(report)
    const { default: ExcelJS } = await import('exceljs')
    const restored = new ExcelJS.Workbook()
    await restored.xlsx.load(await workbook.xlsx.writeBuffer())
    const sheet = restored.getWorksheet('Time Report')!
    const detail = sheet.getRow(headerIndex + 2)
    expect(detail.getCell(12).value).toBe('=unsafe\nlong description')
    expect(detail.getCell(12).type).toBe(ExcelJS.ValueType.String)
    expect(detail.getCell(14).value).toBe(1.5)
    expect(detail.getCell(16).value).toBe(150.5)
    expect(detail.getCell(17).value).toBe(225.75)
    expect(sheet.getRow(headerIndex + 3).getCell(16).value).toBe('')
    expect(sheet.getRow(headerIndex + 3).getCell(17).value).toBe('')
    expect(detail.getCell(3).value).toBe('2026-06-19')
    expect(detail.getCell(5).value).toBe('2026-06-20')

    const header = rows[headerIndex]
    const billableRow = rows[headerIndex + 1]
    const nonBillableRow = rows[headerIndex + 2]

    expect(rows.slice(0, 13)).toEqual([
      ['Time & Billing Detail Report'],
      [
        'Report detail',
        'Detailed time entries with project, client, task, tags, billable status, rates, and computed amounts.',
      ],
      ['Scope', 'All workspace activity'],
      ['Period start', '2026-06-19'],
      ['Period end', '2026-06-19'],
      ['Currency', 'PHP'],
      ['Timezone', 'Asia/Manila'],
      ['Generated', expect.any(String)],
      ['Breakdown', '1 member/group'],
      [''],
      ['Summary'],
      ['Tracked time', '02:30:00'],
      ['Actual time', '02:30:00'],
    ])
    expect(header).toHaveLength(18)
    expect(billableRow).toHaveLength(header.length)
    expect(nonBillableRow).toHaveLength(header.length)
    expect(header.slice(6, 10)).toEqual(['Manual', 'Project', 'Client', 'Task'])
    expect(billableRow.slice(2, 6)).toEqual([
      '2026-06-19',
      '11:30 PM',
      '2026-06-20',
      '01:00 AM',
    ])
    expect(billableRow[6]).toBe('X')
    expect(nonBillableRow[6]).toBe('')
    expect(billableRow[9]).toBe('Payroll review')
    expect(billableRow[13]).toBe('1.50')
    expect(billableRow[15]).toBe('150.50')
    expect(billableRow[16]).toBe('225.75')
    expect(nonBillableRow[15]).toBe('')
    expect(nonBillableRow[16]).toBe('')
    // 25% is its own label: independent of Billable, and no effect on amounts.
    expect(header.slice(14)).toEqual(['Billable', 'Rate/hr', 'Amount', '25%'])
    expect(billableRow[17]).toBe('No')
    expect(nonBillableRow[17]).toBe('Yes')
    expect(detail.getCell(18).value).toBe('No')
    expect(sheet.getRow(headerIndex + 3).getCell(18).value).toBe('Yes')
  })

  it('appends a daily breakdown with every day and a Details column', async () => {
    const report: BulkReport = {
      scopeType: 'all',
      scopeLabel: 'All workspace activity',
      startDate: '2026-12-24',
      endDate: '2026-12-27',
      currency: 'PHP',
      timezone: 'Asia/Manila',
      holidays: [{ date: '2026-12-25', name: 'Christmas Day', source: 'api' }],
      groups: [
        {
          key: 'member-1',
          label: 'Worked Member',
          email: 'worked@example.com',
          entries: [
            {
              id: 'entry-1',
              date: '2026-12-25',
              startedAt: '2026-12-25T01:00:00.000Z',
              endedAt: '2026-12-25T02:30:00.000Z',
              projectName: null,
              clientName: null,
              taskName: null,
              tagNames: [],
              description: 'Holiday shift',
              durationSeconds: 5400,
              entrySource: null,
              billable: true,
              overtime25: false,
              effectiveRate: 100,
              billableAmount: 150,
            },
          ],
          days: [
            {
              date: '2026-12-24',
              weekday: 'Thursday',
              entryCount: 0,
              totalSeconds: 0,
              billableSeconds: 0,
              holidayName: null,
              details: 'No logs',
            },
            {
              date: '2026-12-25',
              weekday: 'Friday',
              entryCount: 1,
              totalSeconds: 5400,
              billableSeconds: 5400,
              holidayName: 'Christmas Day',
              details: 'Holiday – Christmas Day',
            },
            {
              date: '2026-12-26',
              weekday: 'Saturday',
              entryCount: 0,
              totalSeconds: 0,
              billableSeconds: 0,
              holidayName: null,
              details: 'Saturday',
            },
            {
              date: '2026-12-27',
              weekday: 'Sunday',
              entryCount: 0,
              totalSeconds: 0,
              billableSeconds: 0,
              holidayName: null,
              details: 'Sunday',
            },
          ],
          subtotal: {
            totalSeconds: 5400,
            actualSeconds: 5400,
            overlapSeconds: 0,
            billableSeconds: 5400,
            billableAmount: 150,
            entryCount: 1,
          },
        },
      ],
      summary: {
        totalSeconds: 5400,
        actualSeconds: 5400,
        overlapSeconds: 0,
        billableSeconds: 5400,
        nonBillableSeconds: 0,
        billableAmount: 150,
        entryCount: 1,
      },
    }

    const rows = parseCsvRows(buildGroupedTimeReportCsv(report))
    const entryHeader = rows.find((row) => row[0] === 'Member')!
    expect(entryHeader).toHaveLength(18)

    const sectionIndex = rows.findIndex((row) => row[0] === 'Daily Breakdown')
    expect(sectionIndex).toBeGreaterThan(rows.indexOf(entryHeader))
    expect(rows[sectionIndex + 1]).toEqual([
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
    ])
    const daily = rows.slice(sectionIndex + 2, sectionIndex + 6)
    expect(daily.map((row) => [row[2], row[3], row[9]])).toEqual([
      ['2026-12-24', 'Thursday', 'No logs'],
      ['2026-12-25', 'Friday', 'Holiday – Christmas Day'],
      ['2026-12-26', 'Saturday', 'Saturday'],
      ['2026-12-27', 'Sunday', 'Sunday'],
    ])
    expect(daily[1].slice(4, 9)).toEqual([
      '1',
      '01:30:00',
      '1.50',
      '01:30:00',
      '1.50',
    ])

    const workbook = await buildGroupedTimeReportExcelWorkbook(report)
    const { default: ExcelJS } = await import('exceljs')
    const restored = new ExcelJS.Workbook()
    await restored.xlsx.load(await workbook.xlsx.writeBuffer())
    // The entry sheet has no daily rows mixed in.
    const timeSheet = restored.getWorksheet('Time Report')!
    const timeValues: unknown[] = []
    timeSheet.eachRow((row) => timeValues.push(row.getCell(1).value))
    expect(timeValues).not.toContain('Daily Breakdown')

    const sheet = restored.getWorksheet('Daily Breakdown')!
    expect(sheet.rowCount).toBe(5)
    expect(sheet.getRow(1).getCell(10).value).toBe('Details')
    expect(sheet.getRow(3).getCell(5).value).toBe(1)
    expect(sheet.getRow(3).getCell(7).value).toBe(1.5)
    expect(sheet.getRow(3).getCell(10).value).toBe('Holiday – Christmas Day')
    expect(sheet.getRow(5).getCell(10).value).toBe('Sunday')
  })
})
