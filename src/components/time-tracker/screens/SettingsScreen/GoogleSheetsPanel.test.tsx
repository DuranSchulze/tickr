// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { GoogleSheetsPanel } from './GoogleSheetsPanel'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const members = [
  { name: 'Alex Santos', email: 'alex@example.com', status: 'ACTIVE' as const },
  { name: 'Bea Cruz', email: 'bea@example.com', status: 'ACTIVE' as const },
  { name: 'Cara Lim', email: 'cara@example.com', status: 'DISABLED' as const },
]

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('GoogleSheetsPanel', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('lists active members and generates a script for the selected one', () => {
    act(() =>
      root.render(
        <GoogleSheetsPanel workspaceName="Acme Inc" members={members} />,
      ),
    )

    const options = Array.from(
      container.querySelectorAll<HTMLOptionElement>('option'),
    ).map((option) => option.value)

    expect(options).toEqual(['alex@example.com', 'bea@example.com'])

    const script = container.querySelector('pre')?.textContent ?? ''
    expect(script).toContain('Workspace: Acme Inc')
    expect(script).toContain("MEMBER_EMAIL: 'alex@example.com'")
    expect(script).toContain('/api/v1/dtr-integration?user=')
    expect(script).toContain(
      `API_BASE_URL: '${window.location.origin}'`.replace(/\/$/, ''),
    )
  })

  it('regenerates for the chosen tab and date column', () => {
    act(() =>
      root.render(
        <GoogleSheetsPanel workspaceName="Acme Inc" members={members} />,
      ),
    )

    const tabInput = container.querySelectorAll<HTMLInputElement>(
      'input[type="text"], input:not([type])',
    )[0]
    const columnInput = container.querySelectorAll<HTMLInputElement>(
      'input[type="text"], input:not([type])',
    )[1]

    act(() => setInputValue(tabInput, 'DTR December'))
    act(() => setInputValue(columnInput, 'F'))

    const script = container.querySelector('pre')?.textContent ?? ''
    expect(script).toContain("SHEET_TAB: 'DTR December'")
    expect(script).toContain("DATE_COLUMN: 'F'")
  })

  it('refuses a date column that collides with the result columns', () => {
    act(() =>
      root.render(
        <GoogleSheetsPanel workspaceName="Acme Inc" members={members} />,
      ),
    )

    const columnInput = container.querySelectorAll<HTMLInputElement>(
      'input[type="text"], input:not([type])',
    )[1]

    act(() => setInputValue(columnInput, 'B'))

    expect(container.textContent).toContain(
      'Columns B–E hold the results. Pick a different date column.',
    )
    expect(container.querySelector('pre')).toBeNull()
  })

  it('disables sharing when the workspace has no active member', () => {
    act(() =>
      root.render(<GoogleSheetsPanel workspaceName="Acme Inc" members={[]} />),
    )

    const copy = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent.includes('Copy script'),
    )

    expect(copy?.disabled).toBe(true)
  })
})
