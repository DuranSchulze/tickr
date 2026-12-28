import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import {
  buildGoogleSheetsScript,
  isReservedOutputColumn,
  normalizeSheetColumn,
} from '../google-sheets-apps-script'

const baseConfig = {
  baseUrl: 'https://trackly.ph/',
  workspaceName: 'Acme Inc',
  memberEmail: 'alex@example.com',
  tabName: 'DTR December',
  dateColumn: 'A',
  firstDataRow: 2,
}

describe('buildGoogleSheetsScript', () => {
  it('targets the DTR endpoint for the configured member and dates', () => {
    const script = buildGoogleSheetsScript(baseConfig)

    expect(script).toContain('/api/v1/dtr-integration?user=')
    expect(script).toContain("MEMBER_EMAIL: 'alex@example.com'")
    expect(script).toContain("SHEET_TAB: 'DTR December'")
    expect(script).toContain("API_BASE_URL: 'https://trackly.ph'")
    expect(script).toContain("DATE_COLUMN: 'A'")
    expect(script).toContain('FIRST_DATA_ROW: 2')
  })

  it('produces valid Apps Script source', () => {
    const script = buildGoogleSheetsScript(baseConfig)

    expect(() => new vm.Script(script)).not.toThrow()
    expect(script).toContain('function onOpen()')
    expect(script).toContain('function syncDtr()')
    expect(script).toContain('function fetchDtr(isoDate)')
  })

  it('writes into columns B through E', () => {
    const script = buildGoogleSheetsScript(baseConfig)

    expect(script).toContain("TIME_IN_COLUMN: 'B'")
    expect(script).toContain("TIME_OUT_COLUMN: 'C'")
    expect(script).toContain("TOTAL_HOURS_COLUMN: 'D'")
    expect(script).toContain("STATUS_COLUMN: 'E'")
  })

  it('escapes quotes and flattens newlines in configured values', () => {
    const script = buildGoogleSheetsScript({
      ...baseConfig,
      tabName: "Kim's DTR",
      memberEmail: 'o\\brien@example.com',
    })

    expect(script).toContain("SHEET_TAB: 'Kim\\'s DTR'")
    expect(script).toContain("MEMBER_EMAIL: 'o\\\\brien@example.com'")
    expect(() => new vm.Script(script)).not.toThrow()
  })

  it('falls back to safe defaults for empty configuration', () => {
    const script = buildGoogleSheetsScript({
      ...baseConfig,
      baseUrl: 'https://trackly.ph///',
      workspaceName: '   ',
      memberEmail: '  ',
      tabName: '  ',
      dateColumn: 'nope',
      firstDataRow: 0,
    })

    expect(script).toContain("API_BASE_URL: 'https://trackly.ph'")
    expect(script).toContain('Workspace: Workspace')
    expect(script).toContain("SHEET_TAB: 'DTR'")
    expect(script).toContain("DATE_COLUMN: 'A'")
    expect(script).toContain('FIRST_DATA_ROW: 2')
  })
})

describe('sheet column helpers', () => {
  it('normalizes a column to upper case letters', () => {
    expect(normalizeSheetColumn(' a ')).toBe('A')
    expect(normalizeSheetColumn('ab')).toBe('AB')
  })

  it('rejects non-letter columns', () => {
    expect(normalizeSheetColumn('1')).toBe('A')
    expect(normalizeSheetColumn('A1')).toBe('A')
    expect(normalizeSheetColumn('')).toBe('A')
  })

  it('flags the result columns', () => {
    expect(isReservedOutputColumn('b')).toBe(true)
    expect(isReservedOutputColumn('E')).toBe(true)
    expect(isReservedOutputColumn('F')).toBe(false)
  })
})
