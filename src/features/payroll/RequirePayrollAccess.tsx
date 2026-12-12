import type { ReactNode } from 'react'
import { Navigate } from 'react-router'
import { usePermissions } from '../permissions'
import { landingPath } from '../permissions/landing'
import { seesPayroll } from './payrollAccess'

/** Lets in callers with VIEW_PAYROLL_DATA; anyone else goes to their landing screen. */
export function RequirePayrollAccess({ children }: { children: ReactNode }) {
  const { access } = usePermissions()
  if (!seesPayroll(access)) return <Navigate to={landingPath(access)} replace />
  return children
}
