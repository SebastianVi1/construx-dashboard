import { Link, useLocation } from 'react-router'
import { formatMessage, useLocale } from '../../i18n'
import { usePermissions } from '../permissions'
import { endingSoonBanner, readOnlyBanner } from './billingRules'
import './billing.css'

/**
 * Above every Company screen: why nothing saves, or, for the Owner, that the Trial or month is about to end. `/me` is
 * read again on navigation, so it goes once paid.
 */
export function SubscriptionBanner() {
  const { messages: m } = useLocale()
  const { access } = usePermissions()
  const { pathname } = useLocation()
  const reader = readOnlyBanner(access)
  const ending = endingSoonBanner(access)
  if (!reader && !ending) return null

  const text = reader
    ? m.billing.readOnly[reader]
    : formatMessage(m.billing.endingSoon[ending!.kind], { days: String(ending!.days) })

  return (
    <div className="billing-banner">
      <p className="notice" data-tone={reader ? 'error' : undefined} role="status">
        {text}
        {reader !== 'member' && pathname !== '/billing' && (
          <Link className="billing-banner__link" to="/billing">
            {m.billing.readOnly.pay}
          </Link>
        )}
      </p>
    </div>
  )
}
