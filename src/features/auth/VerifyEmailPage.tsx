import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { verifyEmail } from './authApi'
import { AuthLayout } from './AuthLayout'
import { Form, useForm, type FieldConfig } from '../../components/form'
import { makeResetPasswordSchema } from './schemas'
import { rateLimitText } from './retryAfter'
import { readResetToken, resetFailure, type ResetFailure } from './resetState'
import { useLocale } from '../../i18n'
import { verifiedSignInPath } from '../../components/navigation/returnPath'

type VerifyView = 'form' | 'success' | 'error'

const fieldOrder = ['newPassword', 'confirmPassword']

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { messages: m } = useLocale()
  // Read the token once; it stays in state after the address bar is cleaned.
  const [token] = useState(() => readResetToken(searchParams))
  const [view, setView] = useState<VerifyView>(token ? 'form' : 'error')
  const [failure, setFailure] = useState<ResetFailure | null>(null)

  useEffect(() => {
    document.title = `${m.auth.title.verify} | Construx`
  }, [m])

  useEffect(() => {
    // Keep the one-time credential out of history, screenshots and Referer.
    if (searchParams.has('token')) navigate('/verify-email', { replace: true })
  }, [searchParams, navigate])

  const form = useForm({
    initialValues: { newPassword: '', confirmPassword: '' },
    schema: makeResetPasswordSchema(m.validation),
    onSubmit: async ({ newPassword }) => {
      setFailure(null)
      try {
        await verifyEmail(token, newPassword)
      } catch (error) {
        const next = resetFailure(error)
        if (next.kind === 'invalidLink') {
          setView('error')
          return
        }
        setFailure(next)
        throw error
      }
      setView('success')
    },
    onInvalid: (errors) => {
      const firstError = fieldOrder.find((name) => errors[name])
      if (firstError) document.getElementById(`field-${firstError}`)?.focus()
    },
  })

  if (view === 'success') {
    return (
      <AuthLayout title={m.auth.title.verifySuccess} description={m.auth.description.verifySuccess}>
        <div className="auth-status">
          <p role="status">{m.auth.verifyStatus}</p>
        </div>
        <p className="auth-switch"><Link to={verifiedSignInPath(localStorage)}>{m.auth.switch.loginLink}</Link></p>
      </AuthLayout>
    )
  }

  if (view === 'error') {
    return (
      <AuthLayout title={m.auth.title.verifyFailed} description={m.auth.description.verifyFailed}>
        <div className="auth-status">
          <p role="alert">{m.auth.verifyFailedBody}</p>
        </div>
        <p className="auth-switch">
          <Link to="/register">{m.auth.verifyRegisterLink}</Link>
          {' · '}
          <Link to="/login">{m.auth.switch.loginLink}</Link>
        </p>
      </AuthLayout>
    )
  }

  const fields: FieldConfig[] = [
    {
      name: 'newPassword',
      label: m.auth.field.passwordLabel,
      type: 'password',
      autoComplete: 'new-password',
      revealLabels: { show: m.auth.field.showPassword, hide: m.auth.field.hidePassword },
      hint: m.auth.field.newPasswordHint,
    },
    {
      name: 'confirmPassword',
      label: m.auth.field.confirmPasswordLabel,
      type: 'password',
      autoComplete: 'new-password',
      revealLabels: { show: m.auth.field.showPassword, hide: m.auth.field.hidePassword },
    },
  ]

  function failureText(current: ResetFailure | null): string {
    if (current?.kind === 'rateLimited') return rateLimitText(m.auth.error, current.retryAfterSeconds)
    if (current?.kind === 'password') return m.auth.error.verifyPassword
    return m.auth.error.verify
  }

  return (
    <AuthLayout title={m.auth.title.verify} description={m.auth.description.verify}>
      <Form
        controller={form}
        fields={fields}
        submitLabel={m.auth.verifySubmit}
        pendingLabel={m.auth.pending.verify}
      >
        <div className="form-feedback" aria-live="polite" aria-atomic="true">
          {form.submitError && (
            <p className="form-error" role="alert">{failureText(failure)}</p>
          )}
        </div>
      </Form>
    </AuthLayout>
  )
}
