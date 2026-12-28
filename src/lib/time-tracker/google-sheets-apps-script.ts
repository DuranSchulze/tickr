/**
 * Builds the Google Apps Script that fills a sheet's time-in / time-out columns
 * from the public API's DTR endpoint.
 *
 * The script is generated from the workspace settings screen, so an admin gets
 * a copy-paste file already pointed at their workspace, member and tab. It is
 * kept as a pure string builder so the generated code can be unit-tested.
 *
 * Endpoint used: GET /api/v1/dtr-integration?user=<email>&date=<YYYY-MM-DD>
 */

export type GoogleSheetsScriptConfig = {
  /** Origin of the Trackly deployment, e.g. https://trackly.ph */
  baseUrl: string
  /** Workspace name, only used in the generated header comment. */
  workspaceName: string
  /** Member email the DTR is fetched for. */
  memberEmail: string
  /** Tab (sheet) name that holds the dates. */
  tabName: string
  /** Column letter that holds the dates, e.g. A. */
  dateColumn: string
  /** First row that holds data (1-based), e.g. 2 to skip a header row. */
  firstDataRow: number
}

/** Output columns are fixed so the generated range always has four cells. */
export const GOOGLE_SHEETS_OUTPUT_COLUMNS = ['B', 'C', 'D', 'E'] as const

/** Columns the generator writes into — the date column must not collide. */
export function isReservedOutputColumn(column: string): boolean {
  return (GOOGLE_SHEETS_OUTPUT_COLUMNS as readonly string[]).includes(
    column.trim().toUpperCase(),
  )
}

/** Normalizes a column reference to one or two letters, defaulting to A. */
export function normalizeSheetColumn(value: string): string {
  const column = value.trim().toUpperCase()
  return /^[A-Z]{1,2}$/.test(column) ? column : 'A'
}

function quote(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/[\r\n\u2028\u2029]+/g, ' ')
  return `'${escaped}'`
}

export function buildGoogleSheetsScript(
  config: GoogleSheetsScriptConfig,
): string {
  const baseUrl = config.baseUrl.trim().replace(/\/+$/, '')
  const workspaceName = config.workspaceName.trim() || 'Workspace'
  const memberEmail = config.memberEmail.trim()
  const tabName = config.tabName.trim() || 'DTR'
  const dateColumn = normalizeSheetColumn(config.dateColumn)
  const firstDataRow = Math.max(1, Math.trunc(Number(config.firstDataRow)) || 2)

  return `/**
 * Trackly -> Google Sheets daily time record sync
 * Workspace: ${workspaceName.replace(/\s+/g, ' ')}
 * Member:    ${memberEmail.replace(/\s+/g, ' ')}
 *
 * Setup
 * 1. In the spreadsheet: Extensions -> Apps Script.
 * 2. Replace the contents of Code.gs with this file and save.
 * 3. Paste a workspace API key into CONFIG.API_KEY below.
 *    Create one in Trackly: Workspace settings -> API keys.
 * 4. Reload the spreadsheet, then run Trackly -> Sync time in / time out.
 *
 * The date column stays untouched. Results are written to columns
 * B (time in), C (time out), D (total hours) and E (status).
 */

var CONFIG = {
  API_BASE_URL: ${quote(baseUrl)},
  API_KEY: 'PASTE_YOUR_API_KEY_HERE',
  MEMBER_EMAIL: ${quote(memberEmail)},
  SHEET_TAB: ${quote(tabName)},
  DATE_COLUMN: ${quote(dateColumn)},
  FIRST_DATA_ROW: ${firstDataRow},
  TIME_IN_COLUMN: 'B',
  TIME_OUT_COLUMN: 'C',
  TOTAL_HOURS_COLUMN: 'D',
  STATUS_COLUMN: 'E',
  DEFAULT_YEAR: new Date().getFullYear()
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Trackly')
    .addItem('Sync time in / time out', 'syncDtr')
    .addItem('Test connection', 'testConnection')
    .addItem('Clear results', 'clearResults')
    .addToUi()
}

function syncDtr() {
  var sheet = getTargetSheet()
  assertApiKey()

  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet()
  var timeZone = spreadsheet.getSpreadsheetTimeZone()
  var lastRow = sheet.getLastRow()

  if (lastRow < CONFIG.FIRST_DATA_ROW) {
    SpreadsheetApp.getUi().alert('No rows to sync in ' + CONFIG.SHEET_TAB + '.')
    return
  }

  var rowCount = lastRow - CONFIG.FIRST_DATA_ROW + 1
  var dateIndex = columnToIndex(CONFIG.DATE_COLUMN)
  var dates = sheet
    .getRange(CONFIG.FIRST_DATA_ROW, dateIndex, rowCount, 1)
    .getValues()

  var cache = {}
  var rows = []
  var failures = 0

  for (var i = 0; i < dates.length; i++) {
    var isoDate = toIsoDate(dates[i][0], timeZone)

    if (!isoDate) {
      rows.push(['', '', '', ''])
      continue
    }

    if (!cache[isoDate]) {
      cache[isoDate] = fetchDtr(isoDate)
    }

    var result = cache[isoDate]

    if (result.error) {
      failures++
      rows.push(['', '', '', result.error])
    } else {
      rows.push([
        result.timeIn,
        result.timeOut,
        result.totalHours,
        result.entryCount === 0
          ? 'No entries'
          : result.timeOut === ''
            ? 'Timer running'
            : 'OK',
      ])
    }
  }

  writeRows(sheet, rows)

  spreadsheet.toast(
    'Synced ' + rows.length + ' row(s) for ' + CONFIG.MEMBER_EMAIL +
      (failures ? ' - ' + failures + ' failed' : ''),
    'Trackly',
    5,
  )
}

function testConnection() {
  assertApiKey()

  var timeZone = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone()
  var today = Utilities.formatDate(new Date(), timeZone, 'yyyy-MM-dd')
  var result = fetchDtr(today)
  var message = result.error
    ? 'Failed: ' + result.error
    : [
        'Connected.',
        'Member: ' + CONFIG.MEMBER_EMAIL,
        'Date: ' + today,
        'Time in: ' + (result.timeIn || '-'),
        'Time out: ' + (result.timeOut || '-'),
        'Total: ' + result.totalHours,
      ].join('\\n')

  SpreadsheetApp.getUi().alert('Trackly connection', message, SpreadsheetApp.getUi().ButtonSet.OK)
}

function clearResults() {
  var sheet = getTargetSheet()
  var lastRow = sheet.getLastRow()

  if (lastRow < CONFIG.FIRST_DATA_ROW) {
    return
  }

  sheet
    .getRange(
      CONFIG.FIRST_DATA_ROW,
      columnToIndex(CONFIG.TIME_IN_COLUMN),
      lastRow - CONFIG.FIRST_DATA_ROW + 1,
      4,
    )
    .clearContent()
}

function fetchDtr(isoDate) {
  var url =
    CONFIG.API_BASE_URL +
    '/api/v1/dtr-integration?user=' +
    encodeURIComponent(CONFIG.MEMBER_EMAIL) +
    '&date=' +
    encodeURIComponent(isoDate)

  var response = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: { Authorization: 'Bearer ' + CONFIG.API_KEY },
    muteHttpExceptions: true,
  })

  var status = response.getResponseCode()

  if (status !== 200) {
    return { error: describeError(status, response.getContentText()) }
  }

  var data = JSON.parse(response.getContentText()).data || {}

  return {
    timeIn: data.timeIn ? data.timeIn.local : '',
    timeOut: data.timeOut ? data.timeOut.local : '',
    totalHours: data.totalHours || '0:00:00',
    entryCount: data.entryCount || 0,
  }
}

function describeError(status, body) {
  if (status === 401) {
    return 'Invalid or revoked API key'
  }
  if (status === 404) {
    return 'Member not found in this workspace'
  }
  if (status === 429) {
    return 'Rate limited - try again later'
  }

  try {
    var message = JSON.parse(body).error.message
    if (message) {
      return 'HTTP ' + status + ' - ' + message
    }
  } catch (ignored) {
    // Fall through to the status-only message.
  }

  return 'HTTP ' + status
}

function writeRows(sheet, rows) {
  var range = sheet.getRange(
    CONFIG.FIRST_DATA_ROW,
    columnToIndex(CONFIG.TIME_IN_COLUMN),
    rows.length,
    4,
  )

  // Keep "6:48:00 AM" as text so Sheets does not turn it into a time serial.
  range.setNumberFormat('@')
  range.setValues(rows)
}

function toIsoDate(value, timeZone) {
  if (value === null || value === undefined || value === '') {
    return ''
  }

  if (Object.prototype.toString.call(value) === '[object Date]') {
    return isNaN(value.getTime())
      ? ''
      : Utilities.formatDate(value, timeZone, 'yyyy-MM-dd')
  }

  var text = String(value).trim()

  if (!text) {
    return ''
  }

  if (/^\\d{4}-\\d{2}-\\d{2}$/.test(text)) {
    return text
  }

  var normalized = text.replace(/,/g, ' ')
  var withYear = /\\d{4}/.test(normalized)
    ? normalized
    : normalized + ' ' + CONFIG.DEFAULT_YEAR
  var parsed = new Date(withYear)

  return isNaN(parsed.getTime())
    ? ''
    : Utilities.formatDate(parsed, timeZone, 'yyyy-MM-dd')
}

function getTargetSheet() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.SHEET_TAB)

  if (!sheet) {
    throw new Error('Tab not found: ' + CONFIG.SHEET_TAB)
  }

  return sheet
}

function assertApiKey() {
  if (!CONFIG.API_KEY || CONFIG.API_KEY.indexOf('PASTE_') === 0) {
    throw new Error('Add a workspace API key to CONFIG.API_KEY first.')
  }
}

function columnToIndex(column) {
  var letters = String(column || 'A').toUpperCase()
  var index = 0

  for (var i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64)
  }

  return index
}
`
}
