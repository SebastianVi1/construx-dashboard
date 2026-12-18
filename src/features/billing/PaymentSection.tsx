import { useState } from 'react'
import { Form, useForm, type FieldConfig } from '../../components/form'
import { ConfirmDialog } from '../../components/modal'
import { formatMoney } from '../../currency/money'
import { formatMessage, useLocale } from '../../i18n'
import { cancelPaymentRequest, createPaymentRequest, type PaymentRequest, type Subscription } from './billingApi'
import { makePaymentRequestSchema, paymentErrorKind, suggestedLicenses, type PaymentErrorKind } from './billingRules'

type Props = {
  organizationId: string
  subscription: Subscription
  /** Read the Subscription again after a change, or after a refusal that shows it was stale. */
  onChange: () => void
}

/** The pending Payment request with its transfer instructions, or the form to make one. */
export function PaymentSection({ organizationId, subscription, onChange }: Props) {
  const { messages: m } = useLocale()
  const pending = subscription.pendingRequest
  return (
    <section className="page-section" aria-labelledby="billing-payment">
      <div className="page-section__header">
        <h2 id="billing-payment">{pending ? m.billing.payment.pendingTitle : m.billing.payment.title}</h2>
      </div>
      {pending ? (
        <PendingPayment organizationId={organizationId} request={pending} onChange={onChange} />
      ) : (
        <PaymentForm organizationId={organizationId} subscription={subscription} onChange={onChange} />
      )}
    </section>
  )
}

function PaymentForm({ organizationId, subscription, onChange }: Props) {
  const { messages: m } = useLocale()
  const t = m.billing.payment
  const [errorKind, setErrorKind] = useState<PaymentErrorKind>('generic')

  const form = useForm({
    initialValues: { licenses: String(suggestedLicenses(subscription)) },
    schema: makePaymentRequestSchema(subscription.licensesUsed, t.validation),
    onSubmit: async ({ licenses }) => {
      try {
        await createPaymentRequest(organizationId, Number(licenses))
      } catch (error) {
        setErrorKind(paymentErrorKind(error))
        onChange()
        throw error
      }
      onChange()
    },
  })

  const fields: FieldConfig[] = [{ name: 'licenses', label: t.licensesLabel, type: 'number', hint: t.licensesHint }]

  return (
    <Form
      controller={form}
      fields={fields}
      submitLabel={t.submit}
      pendingLabel={t.submitting}
      className="billing-form"
      submitClassName="button button--primary"
    >
      {form.submitError ? (
        <p className="form-error" role="alert">
          {t.error[errorKind]}
        </p>
      ) : null}
    </Form>
  )
}

function PendingPayment({
  organizationId,
  request,
  onChange,
}: {
  organizationId: string
  request: PaymentRequest
  onChange: () => void
}) {
  const { messages: m } = useLocale()
  const t = m.billing.payment
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The transfer is in pesos, so this never follows the currency switcher.
  const amount = `${formatMoney(request.amount, 'MXN', null)} MXN`

  async function cancel() {
    setError(null)
    try {
      await cancelPaymentRequest(organizationId, request.id)
    } catch (failure) {
      setError(t.error[paymentErrorKind(failure)])
      onChange()
      return
    }
    setConfirming(false)
    onChange()
  }

  const facts = [
    [t.amount, amount],
    [t.clabe, request.clabe],
    [t.accountHolder, request.accountHolder],
    [t.reference, request.reference],
    [t.licenses, String(request.licenses)],
  ]

  return (
    <>
      <p className="billing-help">{formatMessage(t.instructions, { amount, reference: request.reference })}</p>
      <dl className="billing-facts">
        {facts.map(([label, value]) => (
          <div className="billing-facts__item" key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="button-row">
        <button type="button" className="button" onClick={() => setConfirming(true)}>
          {t.cancel}
        </button>
      </div>
      {confirming ? (
        <ConfirmDialog
          title={t.cancelTitle}
          body={t.cancelBody}
          confirmLabel={t.cancel}
          pendingLabel={t.cancelling}
          cancelLabel={t.keep}
          error={error}
          onConfirm={cancel}
          onClose={() => {
            setConfirming(false)
            setError(null)
          }}
        />
      ) : null}
    </>
  )
}
