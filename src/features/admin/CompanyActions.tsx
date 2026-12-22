import { useState } from 'react'
import { Form, useForm, type FieldConfig } from '../../components/form'
import { ConfirmDialog, Modal } from '../../components/modal'
import { formatMessage, useLocale } from '../../i18n'
import { changeDates, confirmPayment, rejectPayment, type AdminCompany } from './adminApi'
import { dateChange, makeDateChangeSchema, resolveErrorKind } from './adminRules'

type PendingRequest = NonNullable<AdminCompany['pendingRequest']>

type ResolveProps = {
  company: AdminCompany
  request: PendingRequest
  /** The request as the table shows it, so the dialog names the money being confirmed. */
  summary: string
  onChange: () => void
}

/** Confirm or reject a pending Payment request, each behind a confirmation. */
export function ResolveRequest({ company, request, summary, onChange }: ResolveProps) {
  const { messages: m } = useLocale()
  const t = m.admin
  const [outcome, setOutcome] = useState<'confirm' | 'reject' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function resolve(chosen: 'confirm' | 'reject') {
    setError(null)
    try {
      await (chosen === 'confirm' ? confirmPayment(request.id) : rejectPayment(request.id))
    } catch (failure) {
      setError(t.resolveError[resolveErrorKind(failure)])
      onChange()
      return
    }
    setOutcome(null)
    onChange()
  }

  return (
    <>
      <div className="button-row">
        <button type="button" className="button button--small button--primary" onClick={() => setOutcome('confirm')}>
          {t.confirm}
        </button>
        <button type="button" className="button button--small" onClick={() => setOutcome('reject')}>
          {t.reject}
        </button>
      </div>
      {outcome ? (
        <ConfirmDialog
          title={formatMessage(outcome === 'confirm' ? t.confirmTitle : t.rejectTitle, { company: company.name })}
          body={
            outcome === 'reject' ? t.rejectBody : request.type === 'EXTRA_LICENSES' ? t.confirmExtraBody : t.confirmBody
          }
          confirmLabel={outcome === 'confirm' ? t.confirm : t.reject}
          pendingLabel={outcome === 'confirm' ? t.confirming : t.rejecting}
          cancelLabel={t.cancel}
          confirmTone={outcome === 'confirm' ? 'primary' : 'danger'}
          error={error}
          onConfirm={() => resolve(outcome)}
          onClose={() => {
            setOutcome(null)
            setError(null)
          }}
        >
          <p>{summary}</p>
        </ConfirmDialog>
      ) : null}
    </>
  )
}

/** Change a Company's Trial end or paid-until date by hand. */
export function ChangeDates({ company, onChange }: { company: AdminCompany; onChange: () => void }) {
  const { messages: m } = useLocale()
  const t = m.admin
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        className="button button--small"
        aria-label={formatMessage(t.datesTitle, { company: company.name })}
        onClick={() => setOpen(true)}
      >
        {t.changeDates}
      </button>
      {open ? (
        <Modal title={formatMessage(t.datesTitle, { company: company.name })} description={t.datesHelp} onClose={() => setOpen(false)}>
          <DatesForm
            company={company}
            onCancel={() => setOpen(false)}
            onSaved={() => {
              setOpen(false)
              onChange()
            }}
          />
        </Modal>
      ) : null}
    </>
  )
}

function DatesForm({ company, onCancel, onSaved }: { company: AdminCompany; onCancel: () => void; onSaved: () => void }) {
  const { messages: m } = useLocale()
  const t = m.admin
  const form = useForm({
    initialValues: { trialEndsOn: company.trialEndsOn ?? '', paidUntil: company.paidUntil ?? '' },
    schema: makeDateChangeSchema(company, t.datesUnchanged),
    onSubmit: async (values) => {
      const change = dateChange(company, values)
      if (change) await changeDates(company.id, change)
      onSaved()
    },
  })
  const fields: FieldConfig[] = [
    { name: 'trialEndsOn', label: t.trialEnds, type: 'date' },
    { name: 'paidUntil', label: t.paidUntil, type: 'date' },
  ]

  return (
    <Form
      controller={form}
      fields={fields}
      submitLabel={t.save}
      pendingLabel={t.saving}
      submitClassName="button button--primary"
      actionsClassName="button-row button-row--end modal-actions"
      beforeSubmit={
        <button type="button" className="button" onClick={onCancel} disabled={form.isSubmitting}>
          {t.cancel}
        </button>
      }
    >
      {form.submitError ? (
        <p className="form-error" role="alert">
          {t.datesError}
        </p>
      ) : null}
    </Form>
  )
}
