import { Link, useLocation } from 'react-router'
import { useLocale } from '../../i18n'
import { usePermissions } from '../permissions'
import { readOnlyBanner } from './billingRules'
import './billing.css'

/** Why nothing saves, above every Company screen. `/me` is read again on navigation, so it goes once paid. */
export function ReadOnlyBanner() {
  const { messages: m } = useLocale()
  const t = m.billing.readOnly
  const { access } = usePermissions()
  const { pathname } = useLocation()
  const reader = readOnlyBanner(access)
  if (!reader) return null

  return (
    <div className="billing-banner">
      <p className="notice" data-tone="error" role="status">
        {t[reader]}
        {reader === 'owner' && pathname !== '/billing' && (
          <Link className="billing-banner__link" to="/billing">
            {t.pay}
          </Link>
        )}
      </p>
    </div>
  )
}
