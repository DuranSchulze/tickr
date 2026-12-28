import { useEffect, useMemo, useState } from 'react'
import { Code2, Copy, ExternalLink, FileSpreadsheet } from 'lucide-react'
import { toast } from '#/lib/toast'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { NativeSelect } from '#/components/ui/native-select'
import {
  buildGoogleSheetsScript,
  isReservedOutputColumn,
  normalizeSheetColumn,
} from '#/lib/time-tracker/google-sheets-apps-script'
import type { Member } from '#/lib/time-tracker/types'

type SheetMember = Pick<Member, 'name' | 'email' | 'status'>

export function GoogleSheetsPanel({
  workspaceName,
  members,
}: {
  workspaceName: string
  members: SheetMember[]
}) {
  const activeMembers = useMemo(
    () =>
      members.filter((member) => member.status === 'ACTIVE' && member.email),
    [members],
  )
  const [memberEmail, setMemberEmail] = useState(
    () => activeMembers[0]?.email ?? '',
  )
  const [tabName, setTabName] = useState('DTR')
  const [dateColumn, setDateColumn] = useState('A')
  const [firstDataRow, setFirstDataRow] = useState('2')
  const [baseUrl, setBaseUrl] = useState('')

  // The origin is only known in the browser, so it is filled in after mount.
  useEffect(() => {
    setBaseUrl(window.location.origin)
  }, [])

  const column = normalizeSheetColumn(dateColumn)
  const row = Math.max(1, Math.trunc(Number(firstDataRow)) || 2)
  const columnError = isReservedOutputColumn(column)
    ? 'Columns B–E hold the results. Pick a different date column.'
    : ''

  const script = useMemo(() => {
    if (!baseUrl || !memberEmail || columnError) return ''
    return buildGoogleSheetsScript({
      baseUrl,
      workspaceName,
      memberEmail,
      tabName,
      dateColumn: column,
      firstDataRow: row,
    })
  }, [baseUrl, column, columnError, memberEmail, row, tabName, workspaceName])

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(script)
      toast.success('Script copied')
    } catch {
      toast.error('Could not copy the script', {
        description: 'Select the code and copy it manually.',
      })
    }
  }

  return (
    <section className="rounded-lg border border-stone bg-eggshell p-5 shadow-[var(--shadow-whisper)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="m-0 flex items-center gap-2 text-base font-bold text-foreground">
            <FileSpreadsheet className="size-4 text-primary" />
            Google Sheets
          </h2>
          <p className="m-0 mt-1 max-w-2xl text-sm text-smoke">
            Generate an Apps Script that reads the dates in a tab and fills in
            the time in, time out, and total hours for one member of{' '}
            <span className="font-semibold text-foreground">
              {workspaceName}
            </span>
            . Everything is scoped to this workspace by the API key.
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <a href="/api/docs" target="_blank" rel="noreferrer">
            <ExternalLink className="size-4" />
            API docs
          </a>
        </Button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="grid gap-1.5 text-xs font-semibold text-foreground">
          Member email
          <NativeSelect
            value={memberEmail}
            onChange={(event) => setMemberEmail(event.target.value)}
            aria-label="Member email"
          >
            {activeMembers.length === 0 && <option value="">No members</option>}
            {activeMembers.map((member) => (
              <option key={member.email} value={member.email}>
                {member.name
                  ? `${member.name} — ${member.email}`
                  : member.email}
              </option>
            ))}
          </NativeSelect>
        </label>

        <label className="grid gap-1.5 text-xs font-semibold text-foreground">
          Sheet tab
          <Input
            value={tabName}
            onChange={(event) => setTabName(event.target.value)}
            placeholder="DTR"
            maxLength={100}
          />
        </label>

        <label className="grid gap-1.5 text-xs font-semibold text-foreground">
          Date column
          <Input
            value={dateColumn}
            onChange={(event) => setDateColumn(event.target.value)}
            placeholder="A"
            maxLength={2}
            aria-invalid={columnError ? true : undefined}
          />
        </label>

        <label className="grid gap-1.5 text-xs font-semibold text-foreground">
          First data row
          <Input
            type="number"
            min={1}
            max={10000}
            value={firstDataRow}
            onChange={(event) => setFirstDataRow(event.target.value)}
          />
        </label>

        <label className="grid gap-1.5 text-xs font-semibold text-foreground sm:col-span-2 xl:col-span-4">
          API base URL
          <Input
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            placeholder="https://trackly.ph"
            inputMode="url"
            maxLength={200}
          />
        </label>
      </div>

      {columnError && (
        <p className="m-0 mt-2 text-xs font-semibold text-destructive">
          {columnError}
        </p>
      )}

      <ol className="mt-4 grid gap-1 pl-5 text-sm text-smoke">
        <li>
          In the spreadsheet, open <b>Extensions → Apps Script</b>.
        </li>
        <li>
          Replace the contents of <code>Code.gs</code> with the script below and
          save.
        </li>
        <li>
          Paste a workspace API key into <code>CONFIG.API_KEY</code>. Create it
          above — the key is shown only once, so keep it somewhere safe.
        </li>
        <li>
          Reload the spreadsheet, then run{' '}
          <b>Trackly → Sync time in / time out</b>. <b>Test connection</b>{' '}
          checks the key first.
        </li>
      </ol>

      <div className="mt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 flex items-center gap-2 text-sm font-semibold text-foreground">
            <Code2 className="size-4 text-primary" />
            Apps Script
          </h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleCopy()}
            disabled={!script}
          >
            <Copy className="size-4" />
            Copy script
          </Button>
        </div>

        {script ? (
          <pre className="max-h-96 overflow-auto rounded-md border border-stone bg-warm-taupe/40 p-3 text-[11px] leading-5 text-foreground">
            <code>{script}</code>
          </pre>
        ) : (
          <p className="m-0 rounded-md border border-dashed border-stone p-3 text-sm text-smoke">
            Pick a member, a tab, and a date column to generate the script.
          </p>
        )}
      </div>

      <p className="m-0 mt-3 text-xs text-smoke">
        The API key carries workspace access, so the sheet can only read this
        workspace. Entries are counted on the day they start (workspace
        timezone). Revoke the key in <b>API keys</b> to disconnect the sheet.
      </p>
    </section>
  )
}
