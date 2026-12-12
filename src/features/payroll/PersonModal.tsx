import { useState } from 'react'
import { z } from 'zod'
import { Form, TEXT_LIMITS, useForm, type FieldConfig } from '../../components/form'
import { ConfirmDialog, Modal } from '../../components/modal'
import { formatMessage, useLocale, type Messages } from '../../i18n'
import {
  createPayrollPerson,
  payrollErrorKind,
  removePayrollPerson,
  updatePayrollPerson,
  type PayrollErrorKind,
  type PayrollPerson,
} from './payrollApi'
import { isValidPhone } from './payrollFormat'

type Props = {
  organizationId: string
  /** An external person to edit; without one the dialog adds a new person. */
  person?: PayrollPerson
  onSaved: (person: PayrollPerson, created: boolean) => void
  onRemoved: (person: PayrollPerson) => void
  onClose: () => void
}

function makeSchema(t: Messages['payroll']['validation']) {
  return z.object({
    fullName: z.string().trim().min(1, t.nameRequired).max(TEXT_LIMITS.personName),
    position: z.string().trim().max(TEXT_LIMITS.trade),
    phoneNumber: z.string().refine(isValidPhone, t.phoneInvalid),
  })
}

/** Add someone to pay who is outside the team, or edit and remove one. Members are edited from their profile. */
export function PersonModal({ organizationId, person, onSaved, onRemoved, onClose }: Props) {
  const { messages: m } = useLocale()
  const t = m.payroll
  const editing = person !== undefined
  const [errorKind, setErrorKind] = useState<PayrollErrorKind>('generic')
  const [removing, setRemoving] = useState(false)
  const [removeError, setRemoveError] = useState<string | null>(null)

  const form = useForm({
    initialValues: {
      fullName: person?.fullName ?? '',
      position: person?.position ?? '',
      phoneNumber: person?.phoneNumber ?? '',
    },
    schema: makeSchema(t.validation),
    onSubmit: async (values) => {
      try {
        const saved = editing
          ? await updatePayrollPerson(organizationId, person.id, values)
          : await createPayrollPerson(organizationId, values)
        onSaved(saved, !editing)
      } catch (error) {
        setErrorKind(payrollErrorKind(error))
        throw error
      }
    },
    onInvalid: (errors) => {
      const first = ['fullName', 'position', 'phoneNumber'].find((field) => errors[field])
      if (first) document.getElementById(`field-${first}`)?.focus()
    },
  })

  const fields: FieldConfig[] = [
    {
      name: 'fullName',
      label: t.person.fullName,
      placeholder: t.person.fullNamePlaceholder,
      autoComplete: 'off',
      maxLength: TEXT_LIMITS.personName,
    },
    {
      name: 'position',
      label: t.person.position,
      placeholder: t.person.positionPlaceholder,
      hint: t.person.positionHint,
      autoComplete: 'off',
      maxLength: TEXT_LIMITS.trade,
    },
    {
      name: 'phoneNumber',
      label: t.person.phone,
      type: 'tel',
      placeholder: t.person.phonePlaceholder,
      hint: t.person.phoneHint,
      autoComplete: 'off',
      inputMode: 'tel',
      maxLength: 30,
    },
  ]

  async function remove() {
    if (!person) return
    setRemoveError(null)
    try {
      await removePayrollPerson(organizationId, person.id)
      onRemoved(person)
    } catch (error) {
      setRemoveError(t.error[payrollErrorKind(error)])
    }
  }

  const name = person?.fullName || t.unnamed

  if (removing && person) {
    return (
      <ConfirmDialog
        title={t.person.deleteTitle}
        body={formatMessage(t.person.deleteBody, { name })}
        confirmLabel={t.person.deleteConfirm}
        pendingLabel={t.person.deleting}
        cancelLabel={t.person.cancel}
        error={removeError}
        onConfirm={remove}
        onClose={() => setRemoving(false)}
      />
    )
  }

  return (
    <Modal
      title={editing ? t.person.editTitle : t.person.addTitle}
      description={editing ? formatMessage(t.person.editDescription, { name }) : t.person.addDescription}
      onClose={onClose}
    >
      <Form
        controller={form}
        fields={fields}
        submitLabel={editing ? t.person.submitEdit : t.person.submitAdd}
        pendingLabel={t.person.pending}
        actionsClassName="modal-actions"
        beforeSubmit={
          <>
            {editing ? (
              <button type="button" className="button button--danger" onClick={() => setRemoving(true)}>
                {t.person.delete}
              </button>
            ) : null}
            <button type="button" className="button" onClick={onClose}>
              {t.person.cancel}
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
