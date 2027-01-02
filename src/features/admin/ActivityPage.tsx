import { useRemoteData } from '../../components/data/useRemoteData'
import { useLocale } from '../../i18n'
import { ActivityList } from './ActivityList'
import { listActivity } from './adminApi'
import { AdminData, AdminHeader, AdminPager } from './AdminPieces'
import { pageIndex } from './adminRules'
import { useAdminFilters } from './useAdminFilters'

/** `/admin/activity`: the record of every change a Platform admin made. */
export function ActivityPage() {
  const { messages: m } = useLocale()
  const t = m.admin.activity
  const [params, change] = useAdminFilters()
  const page = pageIndex(params.get('page'))
  const activity = useRemoteData(`admin:activity:${page}`, () => listActivity(page))

  return (
    <div className="page">
      <AdminHeader title={t.title} description={t.description} />
      <AdminData remote={activity}>
        {(data) => (
          <>
            <ActivityList activity={data.items} />
            <AdminPager {...data} onPage={(next) => change({ page: next })} />
          </>
        )}
      </AdminData>
    </div>
  )
}
