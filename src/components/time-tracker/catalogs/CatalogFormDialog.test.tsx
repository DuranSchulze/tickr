// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { CatalogFormDialog } from './CatalogFormDialog'

afterEach(cleanup)

it('labels the open form and lets the user dismiss it', () => {
  const onClose = vi.fn()
  render(
    <CatalogFormDialog title="Edit client" open onClose={onClose}>
      <input aria-label="Client name" />
    </CatalogFormDialog>,
  )

  expect(
    screen
      .getByRole('dialog', { name: 'Edit client' })
      .contains(screen.getByRole('textbox', { name: 'Client name' })),
  ).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Close Edit client' }))
  expect(onClose).toHaveBeenCalledOnce()
})
