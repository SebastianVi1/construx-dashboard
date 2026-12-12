import { useState } from 'react'
import { z } from 'zod'
import { Form, TEXT_LIMITS, useForm, type FieldConfig } from '../../components/form'
import { ConfirmDialog, Modal } from '../../components/modal'
import { formatMessage, useLocale, type Messages } from '../../i18n'
import {
  payrollErrorKind,
  removeBankDetails,
  saveBankDetails,
  type PayrollErrorKind,
  type PayrollPerson,
} from './payrollApi'
import { isValidCard } from './payrollFormat'

type Props = {
  organizationId: string
  person: PayrollPerson
  /** MANAGE_PAYROLL_DATA: without it the dialog is not offered at all. */
  onSaved: (person: PayrollPerson) => void
  onRemoved: (person: PayrollPerson) => void
  onClose: () => void
}

/** Texts the schema needs, so the dialog's validation speaks the active language. */
function makeSchema(t: Messages['payroll']['validation'], hasCard: boolean) {
  return z.object({
    holderName: z.string().trim().min(1, t.holderRequired).max(TEXT_LIMITS.personName * 2),
    bankName: z.string().trim().min(1, t.bankRequired).max(TEXT_LIMITS.brand + 20),
    cardNumber: z.string().refine(
      (value) => (value.trim() === '' ? hasCard : true),
      t.cardRequired,
    ).refine((value) => value.trim() === '' || isValidCard(value), t.cardInvalid),
  })
}

/** Add, change or remove one person's bank details. The card field starts empty even when one is saved. */
export function BankDetailsModal({ organizationId, person, onSaved, onRemoved, onClose }: Props) {
  const { messages: m } = useLocale()
  const t = m.payroll
  const name = person.fullName || t.unnamed
  const hasCard = person.bank !== null
  const [errorKind, setErrorKind] = useState<PayrollErrorKind>('generic')
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState<string | null>(null)

  const form = useForm({
    initialValues: { holderName: person.bank?.holderName ?? '', bankName: person.bank?.bankName ?? '', cardNumber: '' },
    schema: makeSchema(t.validation, hasCard),
    onSubmit: async (values) => {
      try {
        onSaved(await saveBankDetails(organizationId, person.membershipId, values))
      } catch (error) {
        setErrorKind(payrollErrorKind(error))
        throw error
      }
    },
    onInvalid: (errors) => {
      const first = ['holderName', 'bankName', 'cardNumber'].find((field) => errors[field])
      if (first) document.getElementById(`field-${first}`)?.focus()
    },
  })

  const fields: FieldConfig[] = [
    {
      name: 'holderName',
      label: t.modal.holder,
      placeholder: t.modal.holderPlaceholder,
      autoComplete: 'off',
      maxLength: TEXT_LIMITS.personName * 2,
    },
    {
      name: 'bankName',
      label: t.modal.bank,
      placeholder: t.modal.bankPlaceholder,
      autoComplete: 'off',
      maxLength: TEXT_LIMITS.brand + 20,
    },
    {
      name: 'cardNumber',
      label: t.modal.card,
      placeholder: t.modal.cardPlaceholder,
      // Never let the browser offer to save or autofill a card number.
      autoComplete: 'off',
      inputMode: 'numeric',
      spellCheck: false,
      maxLength: 30,
      hint: person.bank ? formatMessage(t.modal.cardKeepHint, { last4: person.bank.cardLast4 }) : undefined,
    },
  ]

  async function remove() {
    setRemoveError(null)
    try {
      await removeBankDetails(organizationId, person.membershipId)
      onRemoved(person)
    } catch (error) {
      setRemoveError(t.error[payrollErrorKind(error)])
    }
  }

  if (removing) {
    return (
      <ConfirmDialog
        title={t.modal.deleteTitle}
        body={formatMessage(t.modal.deleteBody, { name })}
        confirmLabel={t.modal.deleteConfirm}
        pendingLabel={t.modal.deleting}
        cancelLabel={t.modal.cancel}
        error={removeError}
        onConfirm={remove}
        onClose={() => setRemoving(false)}
      />
    )
  }

  return (
    <Modal
      title={hasCard ? t.modal.editTitle : t.modal.addTitle}
      description={formatMessage(t.modal.description, { name })}
      onClose={onClose}
    >
      <Form
        controller={form}
        fields={fields}
        submitLabel={t.modal.submit}
        pendingLabel={t.modal.pending}
        actionsClassName="modal-actions"
        beforeSubmit={
          <>
            {hasCard ? (
              <button type="button" className="button button--danger" onClick={() => setRemoving(true)}>
                {t.modal.delete}
              </button>
            ) : null}
            <button type="button" className="button" onClick={onClose}>
              {t.modal.cancel}
            </button>
          </>
        }
      >
        {form.submitError ? (
          <p className="form-error" role="alert">
            {t.error[errorKind]}
          </p>
        ) : null}
      </Form>
    </Modal>
  )
}
