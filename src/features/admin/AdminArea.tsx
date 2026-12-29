import { Route, Routes } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { NotFoundPage } from '../auth/NotFoundPage'
import { ActivityPage } from './ActivityPage'
import { AdminLayout } from './AdminLayout'
import { seesAdmin } from './adminRules'
import { CompaniesPage } from './CompaniesPage'
import { CompanyPage } from './CompanyPage'
import { OverviewPage } from './OverviewPage'
import { PaymentsPage } from './PaymentsPage'
import { UserPage } from './UserPage'
import { UsersPage } from './UsersPage'

/** Everything under `/admin`: the Platform admin's panel. For anyone else none of it exists. */
export function AdminArea() {
  const { user } = useAuth()
  if (!seesAdmin(user)) return <NotFoundPage />
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<OverviewPage />} />
        <Route path="companies" element={<CompaniesPage />} />
        <Route path="companies/:companyId" element={<CompanyPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="users/:userId" element={<UserPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="activity" element={<ActivityPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
