import { useState } from 'react'
import { api } from '../services/api'
import type { DownloadFile } from '../services/api'
import { ErrorMessage } from './UI'

export function PopShare({ id, reference, code }: { id: string; reference: string; code: string }) {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState('')
  const message = `Proof of payment for transaction ${reference}. Cash-out code: ${code}. Please see the attached POP.`
  const supported = !!(
    file &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  )

  async function prepare() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await api.request<DownloadFile>(`/operations/send/${id}/summary.pdf`, {
        fileTypes: ['application/pdf'],
      })
      setFile(new File([result.blob], `POP-${id}.pdf`, { type: 'application/pdf' }))
    } catch (cause) {
      setError(cause)
    } finally {
      setBusy(false)
    }
  }

  async function share(app: string) {
    if (!file || busy) return
    setBusy(true)
    setError(null)
    setNotice('')
    try {
      // File is already prepared so this call keeps the click's user activation.
      await navigator.share({ files: [file], text: message, title: 'Proof of payment' })
      setNotice(
        `Share dialog closed. Check ${app} to confirm the PDF and cash-out text before sending.`,
      )
    } catch (cause) {
      if (cause && typeof cause === 'object' && 'name' in cause && cause.name === 'AbortError')
        setNotice('Sharing cancelled. Nothing was confirmed as sent.')
      else setError(cause)
    } finally {
      setBusy(false)
    }
  }

  function save() {
    if (!file) return
    const url = URL.createObjectURL(file)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = file.name
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section aria-label="Share proof of payment" className="payout-box">
      <h3>Share proof of payment</h3>
      <p className="workflow-hint">
        Share the POP PDF with a message containing the cash-out code. Choose WhatsApp or Botim and
        the recipient in your device’s share picker.
      </p>
      <ErrorMessage error={error} />
      {!file ? (
        <button className="button secondary" disabled={busy} onClick={() => void prepare()}>
          {busy ? 'Preparing POP…' : 'Prepare POP for sharing'}
        </button>
      ) : (
        <>
          {supported ? (
            <div className="toolbar">
              {['WhatsApp', 'Botim'].map((app) => (
                <button
                  key={app}
                  className="button primary"
                  disabled={busy}
                  onClick={() => void share(app)}
                >
                  Share via {app}
                </button>
              ))}
            </div>
          ) : (
            <p className="workflow-hint">
              This browser cannot share PDF files directly. Download the POP, then attach it and
              paste the message into WhatsApp or Botim.
            </p>
          )}
          <label className="field">
            <span>Cash-out message</span>
            <textarea readOnly value={message} rows={3} />
          </label>
          <div className="toolbar">
            <button className="button secondary" onClick={save}>
              Download POP
            </button>
            <button
              className="button secondary"
              onClick={() => {
                if (!navigator.clipboard) {
                  setNotice('Select and copy the cash-out message above.')
                  return
                }
                void navigator.clipboard
                  .writeText(message)
                  .then(() =>
                    setNotice('Cash-out message copied. Attach the downloaded POP before sending.'),
                  )
                  .catch(setError)
              }}
            >
              Copy cash-out message
            </button>
          </div>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  )
}
