import { Link, useLocation } from 'react-router'
import symbol from '../../assets/logo/symbol.svg'
import symbolOnDark from '../../assets/logo/symbol-on-dark.svg'
import { useLocale } from '../../i18n'
import { useTheme } from '../../theme'
import { seesBilling } from '../billing/billingRules'
import { AccountMenu } from '../profile'
import { CompanySwitcher } from './CompanySwitcher'
import { useOrganizations } from './organizations-context'
import { sectionForPath } from './workspaceNav'

/**
 * Top bar of the workspace: brand, company switcher, where you are, and the account menu.
 * `guideSlotRef` receives the element the phone Guide entry is portalled into: the
 * header stays mounted across a company switch, the guide lives below it per Company.
 */
export function WorkspaceHeader({ guideSlotRef }: { guideSlotRef?: (element: HTMLDivElement | null) => void }) {
  const { messages: m } = useLocale()
  const { theme } = useTheme()
  const t = m.workspace
  const { pathname } = useLocation()
  const section = sectionForPath(pathname)
  // Account and billing take their own page's title; the rest are named by the navigation.
  const sectionLabels = { ...t, account: m.profile.title, billing: m.billing.title }
  const sectionLabel = section ? sectionLabels[section.key] : null
  const { current } = useOrganizations()

  return (
    <header className="workspace-header">
      <Link className="workspace-header__brand" to="/" aria-label={m.auth.brandHome}>
        <img src={theme === 'dark' ? symbolOnDark : symbol} alt="" width="28" height="28" />
      </Link>
      <CompanySwitcher />
      {section && sectionLabel ? (
        <nav className="workspace-breadcrumb" aria-label={t.breadcrumb}>
          <ol>
            <li>
              {section.isRoot ? (
                <span aria-current="page">{sectionLabel}</span>
              ) : (
                <Link to={section.to}>{sectionLabel}</Link>
              )}
            </li>
          </ol>
        </nav>
      ) : null}
      <div className="workspace-header__end">
        <div ref={guideSlotRef} className="workspace-header__guide" />
        <AccountMenu showBilling={seesBilling(current?.myRole)} />
      </div>
    </header>
  )
}
