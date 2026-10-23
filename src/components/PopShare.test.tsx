import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { api } from '../services/api'
import { PopShare } from './PopShare'

afterEach(() => vi.unstubAllGlobals())

describe('POP sharing', () => {
  it.each(['WhatsApp', 'Botim'])('shares the PDF and cash-out message for %s', async (app) => {
    const share = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, share, canShare: () => true })
    vi.spyOn(api, 'request').mockResolvedValue({
      blob: new Blob(['%PDF-synthetic'], { type: 'application/pdf' }),
      filename: 'pop.pdf',
    })
    const user = userEvent.setup()
    render(<PopShare id="42" reference="SYNTHETIC-42" code="123456" />)
    await user.click(screen.getByRole('button', { name: 'Prepare POP for sharing' }))
    expect(share).not.toHaveBeenCalled()
    await user.click(await screen.findByRole('button', { name: `Share via ${app}` }))
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({
        files: [expect.any(File)],
        text: expect.stringContaining('Cash-out code: 123456'),
      }),
    )
    expect(share.mock.calls[0][0].files[0].type).toBe('application/pdf')
    expect(screen.getByRole('status')).toHaveTextContent('confirm the PDF and cash-out text')
  })

  it('provides an attachment and message fallback when file sharing is unsupported', async () => {
    vi.stubGlobal('navigator', { ...navigator, share: undefined, canShare: undefined })
    vi.spyOn(api, 'request').mockResolvedValue({
      blob: new Blob(['%PDF'], { type: 'application/pdf' }),
    })
    const user = userEvent.setup()
    render(<PopShare id="42" reference="SYNTHETIC-42" code="123456" />)
    await user.click(screen.getByRole('button', { name: 'Prepare POP for sharing' }))
    expect(await screen.findByRole('button', { name: 'Download POP' })).toBeVisible()
    expect((screen.getByLabelText('Cash-out message') as HTMLTextAreaElement).value).toContain(
      '123456',
    )
    expect(screen.queryByRole('button', { name: 'Share via WhatsApp' })).not.toBeInTheDocument()
  })

  it('keeps sharing cancellation separate from successful delivery', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      share: vi.fn().mockRejectedValue(new DOMException('Cancelled', 'AbortError')),
      canShare: () => true,
    })
    vi.spyOn(api, 'request').mockResolvedValue({ blob: new Blob(['%PDF']) })
    const user = userEvent.setup()
    render(<PopShare id="42" reference="SYNTHETIC-42" code="123456" />)
    await user.click(screen.getByRole('button', { name: 'Prepare POP for sharing' }))
    await user.click(await screen.findByRole('button', { name: 'Share via Botim' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Sharing cancelled')
  })
})
