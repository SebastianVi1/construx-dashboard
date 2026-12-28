import { useState } from 'react'
import { Modal } from '../../components/modal'
import { formatMessage, useLocale } from '../../i18n'
import { downloadCleanPlan, downloadPlanWithPins } from './planDownload'
import type { Pin } from './pinsApi'
import './floor-plans.css'

type PlanDownloadDialogProps = {
  organizationId: string
  siteId: string
  floorPlanId: string
  /** The pins the list shows, which are the ones a marked copy includes; null while they are not loaded. */
  pins: Pin[] | null
  onClose: () => void
}

export function PlanDownloadDialog({ organizationId, siteId, floorPlanId, pins, onClose }: PlanDownloadDialogProps) {
  const { messages: m, locale } = useLocale()
  const t = m.floorPlans
  const [busy, setBusy] = useState<'clean' | 'pins' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function download(choice: 'clean' | 'pins') {
    if (busy) return
    const ref = { organizationId, siteId, floorPlanId }
    setBusy(choice)
    setError(null)
    try {
      await (choice === 'clean' ? downloadCleanPlan(ref) : downloadPlanWithPins(ref, pins ?? [], t, locale))
      onClose()
    } catch (failure) {
      setError(failure instanceof Error && failure.name === 'ProtectedPdfError' ? t.download.protected : t.download.error)
      setBusy(null)
    }
  }

  return (
    <Modal title={t.download.title} description={t.download.body} onClose={busy ? () => {} : onClose}>
      <div className="floor-plan-download">
        <button
          type="button"
          className="floor-plan-download__option"
          disabled={busy !== null}
          aria-busy={busy === 'clean'}
          onClick={() => void download('clean')}
        >
          <strong>{t.download.clean}</strong>
          <span>{t.download.cleanHint}</span>
        </button>
        <button
          type="button"
          className="floor-plan-download__option"
          disabled={busy !== null || !pins?.length}
          aria-busy={busy === 'pins'}
          onClick={() => void download('pins')}
        >
          <strong>{formatMessage(t.download.withPins, { count: pins?.length ?? 0 })}</strong>
          <span>{pins && pins.length === 0 ? t.download.noPins : t.download.withPinsHint}</span>
        </button>
        {busy ? <p role="status">{t.download.preparing}</p> : null}
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="button-row button-row--end modal-actions">
          <button type="button" className="button" onClick={onClose} disabled={busy !== null}>
            {t.dialog.cancel}
          </button>
        </div>
      </div>
    </Modal>
  )
}
