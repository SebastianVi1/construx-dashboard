import { FloorPlanGallerySkeleton } from './FloorPlanSkeletons'
import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { useLocale } from '../../i18n'
import { useRemoteData } from '../../components/data/useRemoteData'
import { useCurrentOrganization } from '../organizations/organizations-context'
import { usePermissions } from '../permissions'
import { deleteFloorPlan, listFloorPlans, type FloorPlan } from './floorPlansApi'
import { PDF_CONTENT_TYPE } from './pdfPlan'
import { PlanThumbnail } from './PlanThumbnail'
import { FloorPlanUploadDialog } from './FloorPlanUploadDialog'
import './floor-plans.css'

/** The old floor-plans route; the list now lives in the site's Plans tab. */
export function SiteFloorPlansPage() {
  const { siteId = '' } = useParams()
  return <Navigate to={`/sites/${encodeURIComponent(siteId)}?tab=plans`} replace />
}

/** Floor plans of one site, shown in the site's Plans tab. */
export function SiteFloorPlans({ siteId }: { siteId: string }) {
  const { messages: m } = useLocale()
  const t = m.floorPlans
  const organization = useCurrentOrganization()
  const { can } = usePermissions()
  const [showUpload, setShowUpload] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const orgId = organization?.id ?? ''
  const canManage = can('MANAGE_PLAN') ?? false
  // Thumbnails use presigned URLs, so a list from a past visit would show expired images.
  const remote = useRemoteData(`floor-plans-${siteId}`, () => listFloorPlans(orgId, siteId), { remember: false })

  if (!siteId || !organization) return null

  function handleUploaded(fp: FloorPlan) {
    remote.update((prev) => (prev ? [fp, ...prev] : [fp]))
    setShowUpload(false)
    setNotice(t.uploaded)
    setTimeout(() => setNotice(null), 4000)
  }

  async function handleDelete(fp: FloorPlan) {
    if (!confirm(fp.name)) return
    setDeletingId(fp.id)
    try {
      await deleteFloorPlan(orgId, siteId, fp.id)
      remote.update((prev) => prev?.filter((p) => p.id !== fp.id) ?? [])
      setNotice(t.deleted)
      setTimeout(() => setNotice(null), 4000)
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section className="page-section" aria-labelledby="site-floor-plans-heading">
      <div className="page-section__header">
        <div>
          <h2 id="site-floor-plans-heading">{t.title}</h2>
          <p>{t.description}</p>
        </div>
        {canManage ? (
          <button type="button" className="button button--primary" onClick={() => setShowUpload(true)}>
            {t.upload}
          </button>
        ) : null}
      </div>

      {notice ? <div className="notice" data-tone="success" role="status">{notice}</div> : null}

      {remote.status === 'loading' && !remote.data ? (
        <FloorPlanGallerySkeleton />
      ) : remote.status === 'error' ? (
        <div className="empty-state">
          <p>{t.loadError}</p>
          <button type="button" className="button" onClick={() => remote.reload()}>
            {t.retry}
          </button>
        </div>
      ) : remote.data?.length === 0 ? (
        <div className="empty-state">
          <p>{canManage ? t.emptyBody : t.emptyBodyReadOnly}</p>
          {canManage ? (
            <button type="button" className="button button--primary" onClick={() => setShowUpload(true)}>
              {t.uploadFirst}
            </button>
          ) : null}
        </div>
      ) : (
        <ul className="floor-plan-list" aria-label={t.title}>
          {remote.data?.map((fp) => (
            <li key={fp.id} className="floor-plan-card">
              <div className="floor-plan-card__thumb">
                {fp.status === 'READY' && fp.viewUrl ? (
                  fp.contentType === PDF_CONTENT_TYPE ? (
                    <PlanThumbnail url={fp.viewUrl} pageNumber={fp.pageNumber} name={fp.name} failedLabel={t.viewError} />
                  ) : (
                    <img src={fp.viewUrl} alt={fp.name} loading="lazy" />
                  )
                ) : (
                  <span className={`floor-plan-card__status floor-plan-card__status--${fp.status.toLowerCase()}`}>
                    {m.floorPlans.status[fp.status]}
                  </span>
                )}
              </div>
              <div className="floor-plan-card__info">
                <p className="floor-plan-card__name">{fp.name}</p>
                {fp.level ? <p className="floor-plan-card__meta">{fp.level}</p> : null}
                <div className="button-row">
                  <Link
                    className="button button--primary"
                    to={`/sites/${encodeURIComponent(siteId)}/floor-plans/${encodeURIComponent(fp.id)}`}
                  >
                    {t.open.replace('{name}', fp.name)}
                  </Link>
                  {canManage ? (
                    <button
                      type="button"
                      className="button button--danger"
                      disabled={deletingId === fp.id}
                      onClick={() => void handleDelete(fp)}
                      aria-busy={deletingId === fp.id}
                    >
                      {deletingId === fp.id ? t.deleting : t.delete}
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {showUpload ? (
        <FloorPlanUploadDialog
          organizationId={orgId}
          siteId={siteId}
          onUploaded={handleUploaded}
          onClose={() => setShowUpload(false)}
        />
      ) : null}
    </section>
  )
}
