import { useState, type ReactNode } from 'react'
import { Form, useForm, type FieldConfig } from '../../components/form'
import { ConfirmDialog } from '../../components/modal'
import { formatMoney } from '../../currency/money'
import { formatMessage, useLocale } from '../../i18n'
import { cancelPaymentRequest, createPaymentRequest, type PaymentRequest, type Subscription } from './billingApi'
import {
  extraPaymentLapsed,
  formatDay,
  makeExtraLicensesSchema,
  makePaymentRequestSchema,
  offersExtraLicenses,
  paymentErrorKind,
  suggestedLicenses,
  type PaymentErrorKind,
} from './billingRules'

type Props = {
  organizationId: string
  subscription: Subscription
  /** Read the Subscription again after a change, or after a refusal that shows it was stale. */
  onChange: () => void
}

/** The pending Payment request with its transfer instructions, or the forms to make one. */
export function PaymentSection({ organizationId, subscription, onChange }: Props) {
  const { messages: m } = useLocale()
  const t = m.billing.payment
  const pending = subscription.pendingRequest
  if (pending) {
    return (
      <Section id="billing-payment" title={t.pendingTitle}>
        {extraPaymentLapsed(subscription) ? <p className="form-error">{t.lapsed}</p> : null}
        <PendingPayment organizationId={organizationId} request={pending} onChange={onChange} />
      </Section>
    )
  }
  return (
    <>
      {offersExtraLicenses(subscription) ? (
        <Section id="billing-extra" title={t.extraTitle}>
          <ExtraLicensesForm organizationId={organizationId} subscription={subscription} onChange={onChange} />
        </Section>
      ) : null}
      <Section id="billing-payment" title={t.title}>
        <MonthForm organizationId={organizationId} subscription={subscription} onChange={onChange} />
      </Section>
    </>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="page-section" aria-labelledby={id}>
      <div className="page-section__header">
        <h2 id={id}>{title}</h2>
      </div>
      {children}
    </section>
  )
}

function MonthForm({ organizationId, subscription, onChange }: Props) {
  const { messages: m } = useLocale()
  const t = m.billing.payment
  return (
    <RequestForm
      field={{ name: 'licenses', label: t.licensesLabel, type: 'number', hint: t.licensesHint }}
      initialValue={String(suggestedLicenses(subscription))}
      schema={makePaymentRequestSchema(subscription.licensesUsed, t.validation)}
      create={(licenses) => createPaymentRequest(organizationId, 'MONTH', licenses)}
      submitLabel={t.submit}
      onChange={onChange}
    />
  )
}

function ExtraLicensesForm({ organizationId, subscription, onChange }: Props) {
  const { messages: m, locale } = useLocale()
  const t = m.billing.payment
  const until = subscription.paidUntil ? formatDay(subscription.paidUntil, locale) : ''
  return (
    <RequestForm
      field={{ name: 'added', label: t.extraLabel, type: 'number', hint: formatMessage(t.extraHint, { date: until }) }}
      initialValue="1"
      schema={makeExtraLicensesSchema(t.validation)}
      create={(added) => createPaymentRequest(organizationId, 'EXTRA_LICENSES', added)}
      submitLabel={t.extraSubmit}
      onChange={onChange}
    />
  )
}

function RequestForm({
  field,
  initialValue,
  schema,
  create,
  submitLabel,
  onChange,
}: {
  field: FieldConfig
  initialValue: string
  schema: ReturnType<typeof makePaymentRequestSchema> | ReturnType<typeof makeExtraLicensesSchema>
  create: (licenses: number) => Promise<unknown>
  submitLabel: string
  onChange: () => void
}) {
  const { messages: m } = useLocale()
  const t = m.billing.payment
  const [errorKind, setErrorKind] = useState<PaymentErrorKind>('generic')

  const form = useForm<Record<string, string>>({
    initialValues: { [field.name]: initialValue },
    schema,
    onSubmit: async (values) => {
      try {
        await create(Number(values[field.name]))
      } catch (error) {
        setErrorKind(paymentErrorKind(error))
        onChange()
        throw error
      }
      onChange()
    },
  })

  return (
    <Form
      controller={form}
      fields={[field]}
      submitLabel={submitLabel}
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
    [request.type === 'EXTRA_LICENSES' ? t.added : t.licenses, String(request.licenses)],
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
