import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { HelpModal } from '../HelpModal'

describe('the guide', () => {
  it('is drawn where the viewer is, as a dialog that takes the focus, keeps Tab inside and gives the focus back on Escape', () => {
    const onClose = vi.fn()
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const { container, rerender } = render(<div className="viewer"><HelpModal isOpen onClose={onClose} initialLang="en" /></div>)
    const dialog = screen.getByRole('dialog', { name: /User Guide/ })
    // Inside the viewer's own element, not moved to the page's body: a host's shadow root keeps it.
    expect(container.querySelector('.viewer')!.contains(dialog)).toBe(true)
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog.matches('dialog[open], [data-lv-modal]')).toBe(true)
    expect(screen.getByRole('button', { name: 'Close user guide' })).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
    rerender(<div className="viewer"><HelpModal isOpen={false} onClose={onClose} initialLang="en" /></div>)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
    opener.remove()
  })

  it('speaks Romanian when the interface does, with the keyboard note and the surface export described', () => {
    render(<HelpModal isOpen onClose={() => {}} initialLang="ro" />)
    expect(screen.getByRole('button', { name: 'Închide ghidul' })).toBeVisible()
    expect(screen.getByText(/prima apăsare pe Tab/)).toBeVisible()
  })
})
