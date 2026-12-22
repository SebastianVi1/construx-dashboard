import { useState } from 'react'
import { Link } from 'react-router'
import { ChevronDownIcon, DocumentIcon, SignOutIcon, TeamIcon, UserIcon } from '../../components/icons'
import { usePopover } from '../../components/popover'
import { devTools } from '../../config/env'
import { CurrencySwitcher, ExchangeRateNote } from '../../currency'
import { LocaleSwitcher, useLocale } from '../../i18n'
import { ThemeSwitcher } from '../../theme'
import { seesAdmin } from '../admin/adminRules'
import { useAuth } from '../auth/auth-context'
import { Avatar } from './Avatar'
import { DevTourItem } from './DevTourItem'
import { displayName } from './profileDisplay'
import { useMyProfile } from './useMyProfile'
import './profile.css'

/**
 * Who is signed in, at the end of the workspace header: profile, language and
 * sign out, plus "Start tour" under `vite dev` only.
 */
export function AccountMenu({ showBilling = false }: { showBilling?: boolean }) {
  const { messages: m } = useLocale()
  const { user, signOut } = useAuth()
  const profile = useMyProfile()
  const { open, triggerRef, panelRef, panelId, toggle, close } = usePopover()
  const [signingOut, setSigningOut] = useState(false)

  if (!user) return null

  const fullName = profile.data?.fullName ?? null
  const name = displayName(fullName, user.email)

  const leave = async () => {
    setSigningOut(true)
    try {
      await signOut()
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="account-menu">
      <button
        ref={triggerRef}
        type="button"
        className="account-menu__trigger"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        aria-label={`${m.workspace.accountMenu}: ${name}`}
      >
        <Avatar fullName={fullName} email={user.email} avatarUrl={profile.data?.avatarUrl} decorative />
        <span className="account-menu__name">{name}</span>
        <ChevronDownIcon className="account-menu__chevron" width="16" height="16" />
      </button>

      <div ref={panelRef} id={panelId} className="popover account-menu__panel" hidden={!open}>
        <div className="account-menu__who">
          <Avatar fullName={fullName} email={user.email} avatarUrl={profile.data?.avatarUrl} decorative />
          <span className="account-menu__who-text">
            <span className="popover__item-title">{name}</span>
            {fullName?.trim() ? <span className="popover__item-meta">{user.email}</span> : null}
          </span>
        </div>
        <Link className="popover__item" to="/account" onClick={() => close(false)}>
          <UserIcon width="18" height="18" />
          <span>{m.profile.title}</span>
        </Link>
        {showBilling ? (
          <Link className="popover__item" to="/billing" onClick={() => close(false)}>
            <DocumentIcon width="18" height="18" />
            <span>{m.billing.title}</span>
          </Link>
        ) : null}
        {seesAdmin(user) ? (
          <Link className="popover__item" to="/admin" onClick={() => close(false)}>
            <TeamIcon width="18" height="18" />
            <span>{m.admin.title}</span>
          </Link>
        ) : null}
        <div className="popover__row">
          <span>{m.common.language}</span>
          <LocaleSwitcher />
        </div>
        <div className="popover__row">
          <span>{m.common.currency}</span>
          <CurrencySwitcher />
        </div>
        <ExchangeRateNote className="account-menu__rate" />
        <div className="popover__row">
          <span>{m.common.theme}</span>
          <ThemeSwitcher />
        </div>
        {devTools ? <DevTourItem onStart={() => close(false)} /> : null}
        <div className="popover__footer">
          <button
            type="button"
            className="popover__item popover__item--danger"
            disabled={signingOut}
            onClick={() => void leave()}
          >
            <SignOutIcon width="18" height="18" />
            <span>{signingOut ? m.auth.account.signingOut : m.auth.account.signOut}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
