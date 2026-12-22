import { useEffect } from 'react'
import { Navigate } from 'react-router'
import { useRemoteData } from '../../components/data/useRemoteData'
import { Notice, SkeletonList } from '../../components/page'
import { formatMoney } from '../../currency/money'
import { formatMessage, useLocale } from '../../i18n'
import { useCurrentOrganization } from '../organizations/organizations-context'
import { usePermissions } from '../permissions'
import { landingPath } from '../permissions/landing'
import { getSubscription } from './billingApi'
import { billingView, formatDay, seesBilling, upcomingChange } from './billingRules'
import { PaymentSection } from './PaymentSection'
import './billing.css'

/** `/billing`: the Owner reads the company's Subscription and asks to pay. */
export function BillingPage() {
  const { access } = usePermissions()
  if (!seesBilling(access?.role)) return <Navigate to={landingPath(access)} replace />
  return <OwnerBilling />
}

function OwnerBilling() {
  const organization = useCurrentOrganization()
  const { messages: m, locale } = useLocale()
  const t = m.billing
  const subscription = useRemoteData(`${organization.id}:billing`, () => getSubscription(organization.id))
  const view = subscription.data ? billingView(subscription.data) : null
  const upcoming = subscription.data ? upcomingChange(subscription.data) : null

  useEffect(() => {
    document.title = `${t.title} | Construx`
  }, [t.title])

  return (
    <div className="page">
      <header className="page-header">
        <div className="page-header__text">
          <h1>{t.title}</h1>
          <p>{t.description}</p>
        </div>
      </header>

      {subscription.status === 'error' ? (
        <Notice tone="error" action={{ label: m.workspace.retry, onClick: subscription.reload }}>
          {t.error}
        </Notice>
      ) : subscription.data && view ? (
        <>
          <section className="page-section">
            <dl className="billing-facts">
              <Fact label={t.status} value={t.statuses[subscription.data.status]} />
              {view.date ? <Fact label={t.dates[view.date.kind]} value={formatDay(view.date.on, locale)} /> : null}
              {view.daysLeft !== null ? <Fact label={t.daysLeft} value={String(view.daysLeft)} /> : null}
              <Fact label={t.licensesUsed} value={String(subscription.data.licensesUsed)} />
              <Fact label={t.licensesBought} value={String(subscription.data.licenses)} />
              {upcoming ? (
                <Fact
                  label={formatMessage(t.licensesFrom, { date: formatDay(upcoming.from, locale) })}
                  value={String(upcoming.licenses)}
                />
              ) : null}
              <Fact
                label={t.price}
                // The transfer is in pesos, so this never follows the currency switcher.
                value={formatMessage(t.priceValue, {
                  price: formatMoney(subscription.data.pricePerLicense, 'MXN', null),
                })}
              />
            </dl>
            <p className="billing-help">{t.licenseHelp}</p>
            {upcoming?.capped ? (
              <p className="billing-help">{formatMessage(t.upcomingCap, { licenses: String(upcoming.licenses) })}</p>
            ) : null}
          </section>
          <PaymentSection organizationId={organization.id} subscription={subscription.data} onChange={subscription.reload} />
        </>
      ) : (
        <SkeletonList />
      )}
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="billing-facts__item">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
