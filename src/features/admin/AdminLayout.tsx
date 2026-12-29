import { useEffect, useRef, type MouseEvent } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import symbol from '../../assets/logo/symbol.svg'
import symbolOnDark from '../../assets/logo/symbol-on-dark.svg'
import { DocumentIcon, SitesIcon, TasksIcon, TeamIcon } from '../../components/icons'
import { BackLink } from '../../components/page'
import { useLocale } from '../../i18n'
import { useTheme } from '../../theme'
import { FinanceIcon } from '../org-finance/FinanceIcon'
import '../organizations/workspace.css'
import { AccountMenu } from '../profile'
import './admin.css'

const MAIN_ID = 'admin-main'

const destinations = [
  { key: 'overview', to: '/admin', Icon: FinanceIcon },
  { key: 'companies', to: '/admin/companies', Icon: SitesIcon },
  { key: 'users', to: '/admin/users', Icon: TeamIcon },
  { key: 'payments', to: '/admin/payments', Icon: DocumentIcon },
  { key: 'activity', to: '/admin/activity', Icon: TasksIcon },
] as const

/** The workspace frame without a company: its own destinations, the account menu and the way back. */
export function AdminLayout() {
  const { messages: m } = useLocale()
  const { theme } = useTheme()
  const { pathname } = useLocation()
  const t = m.admin
  const mainRef = useRef<HTMLElement>(null)
  const lastPath = useRef(pathname)

  // Move focus to the new page so keyboard and screen reader users land on it.
  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    mainRef.current?.focus()
    window.scrollTo(0, 0)
  }, [pathname])

  const skipToMain = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    mainRef.current?.focus()
  }

  const links = (prefix: 'workspace-nav' | 'workspace-tabbar') =>
    destinations.map(({ key, to, Icon }) => (
      <li key={key} className={`${prefix}__item`}>
        <NavLink className={`${prefix}__link`} to={to} end={key === 'overview'}>
          <Icon className={`${prefix}__icon`} />
          <span className={`${prefix}__label`}>{t.nav[key]}</span>
        </NavLink>
      </li>
    ))

  return (
    <div className="workspace">
      <a className="skip-link" href={`#${MAIN_ID}`} onClick={skipToMain}>
        {m.workspace.skipToContent}
      </a>
      <header className="workspace-header">
        <Link className="workspace-header__brand" to="/admin" aria-label={t.title}>
          <img src={theme === 'dark' ? symbolOnDark : symbol} alt="" width="28" height="28" />
        </Link>
        <span className="admin-header__title">{t.title}</span>
        <div className="workspace-header__end">
          <BackLink to="/">{t.back}</BackLink>
          <AccountMenu />
        </div>
      </header>
      <nav className="workspace-nav" aria-label={t.navLabel}>
        <ul className="workspace-nav__list">{links('workspace-nav')}</ul>
      </nav>
      <main id={MAIN_ID} ref={mainRef} tabIndex={-1} className="workspace-main">
        <Outlet />
      </main>
      <nav className="workspace-tabbar" aria-label={t.navLabel}>
        <ul className="workspace-tabbar__list">{links('workspace-tabbar')}</ul>
      </nav>
    </div>
  )
}
