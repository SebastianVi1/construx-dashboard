import { FloorPlanWorkspaceSkeleton } from './FloorPlanSkeletons'
import { useRef, useState } from 'react'
import { useParams } from 'react-router'
import { BackLink } from '../../components/page'
import L from 'leaflet'
import { useLocale } from '../../i18n'
import { useCurrentOrganization } from '../organizations/organizations-context'
import { usePermissions } from '../permissions'
import { FloorPlanViewer } from './FloorPlanViewer'
import { ZoneLayer } from './ZoneLayer'
import { ZoneDrawTool } from './ZoneDrawTool'
import { ZonePanel } from './ZonePanel'
import { AssignmentPanel } from './AssignmentPanel'
import { OccupantBubble } from './OccupantBubble'
import type { Zone } from './zonesApi'
import { createAssignment, reassignToZone } from './zoneAssignmentsApi'
import type { DraggableResource, ReassignDrag } from './zoneAssignmentsApi'
import { memberName, occupantAnchorKey } from './zoneOccupants'
import type { Occupant } from './zoneOccupants'
import { useFloorPlan } from './useFloorPlan'
import { usePlanAttendance } from './usePlanAttendance'
import { overlayAttendance } from './attendanceOverlay'
import { localIsoDate } from './floorPlanStateApi'
import { PinIcon } from './floorPlanIcons'
import { PinLayer } from './PinLayer'
import { PinAddTool } from './PinAddTool'
import { PinSheet, type PinSheetMode } from './PinSheet'
import { PlanDownloadDialog } from './PlanDownloadDialog'
import { PinListPanel, type PinListFilters } from './PinListPanel'
import { usePins } from './usePins'
import { visiblePins } from './pinForm'
import type { Pin } from './pinsApi'
import './floor-plans.css'

/** A plan without a saved scale draws in plan units: one unit per pixel. */
const UNCALIBRATED_METERS_PER_PX = 1

export function FloorPlanPage() {
  const { siteId = '', floorPlanId = '' } = useParams()
  const { messages: m } = useLocale()
  const t = m.floorPlans
  const organization = useCurrentOrganization()

  const { can } = usePermissions()
  const canManagePlan = can('MANAGE_PLAN') ?? false
  // Tasks a pin may link to, and create: creating one takes both task permissions, as the activity API does
  const taskAccess = {
    canLink: can('VIEW_ACTIVITY', siteId),
    canCreate: can('MANAGE_ACTIVITY', siteId) && can('ASSIGN_ACTIVITY', siteId),
  }

  const orgId = organization?.id ?? ''
  const plan = useFloorPlan(orgId, siteId, floorPlanId)
  const { floorPlan, calibration, zones, assignments } = plan
  // Today's Attendance is combined on the dashboard; the plan state itself knows nothing about it.
  const attendance = usePlanAttendance(orgId, siteId)
  const occupantsByZone = overlayAttendance(plan.occupantsByZone, attendance.data, localIsoDate(), zones)

  const [mapInstance, setMapInstance] = useState<L.Map | null>(null)

  // Zone state
  const [zonesVisible, setZonesVisible] = useState(true)
  const [selectedZone, setSelectedZone] = useState<Zone | null>(null)
  const [zoneConflictBanner, setZoneConflictBanner] = useState(false)

  // Pin state: the list's filters also decide which pins the plan shows
  const [pinsVisible, setPinsVisible] = useState(true)
  const [pinFilters, setPinFilters] = useState<PinListFilters>({ showClosed: false })
  const [addingPin, setAddingPin] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [pinSheet, setPinSheet] = useState<PinSheetMode | null>(null)
  const pins = usePins(orgId, siteId, floorPlanId, pinFilters)
  const shownPins = visiblePins(pins.pins, pinFilters)

  // Assignment state
  const [draggingResource, setDraggingResource] = useState<DraggableResource | null>(null)
  const [draggingReassign, setDraggingReassign] = useState<ReassignDrag | null>(null)
  const [assignError, setAssignError] = useState(false)
  // One drop at a time: a second drop while the first is saving would assign or move twice.
  const dropping = useRef(false)

  function saveDrop(request: () => Promise<unknown>, reload: () => void) {
    if (dropping.current) return
    dropping.current = true
    setAssignError(false)
    request()
      .then(reload)
      .catch(() => setAssignError(true))
      .finally(() => {
        dropping.current = false
      })
  }
  const [overlayHost, setOverlayHost] = useState<HTMLDivElement | null>(null)
  const [selectedOccupant, setSelectedOccupant] = useState<{ zone: Zone; occupant: Occupant } | null>(null)

  const handleMapReady = (map: L.Map) => {
    setMapInstance(map)
  }

  const handleZoneCreated = (zone: Zone) => {
    plan.applyZoneChange({ kind: 'created', zone })
  }

  const handleZoneUpdated = (zone: Zone) => {
    plan.applyZoneChange({ kind: 'updated', zone })
    setSelectedZone(zone)
  }

  const handleZoneDeleted = (zoneId: string) => {
    plan.applyZoneChange({ kind: 'deleted', zoneId })
    setSelectedZone(null)
  }

  const handleZoneConflict = () => {
    setZoneConflictBanner(true)
    setSelectedZone(null)
  }

  const handlePinPlaced = (x: number, y: number) => {
    setAddingPin(false)
    setSelectedZone(null)
    setPinSheet({ kind: 'create', x, y })
  }

  const openPin = (pin: Pin, center: boolean) => {
    setAddingPin(false)
    setPinSheet({ kind: 'view', pinId: pin.id })
    if (center) mapInstance?.panTo([pin.y, pin.x])
  }

  if (!siteId || !floorPlanId || !organization) return null

  const isReady = floorPlan?.status === 'READY'
  // A plan saved with a scale keeps its metres; the rest draw in plan units.
  const metersPerPx = calibration?.metersPerPx ?? UNCALIBRATED_METERS_PER_PX
  const showRoster = canManagePlan

  return (
    <div className="page page--wide">
      <header className="page-header">
        <div className="page-header__text">
          <nav aria-label="breadcrumb">
            <BackLink to={`/sites/${encodeURIComponent(siteId)}?tab=plans`}>{t.back}</BackLink>
          </nav>
          {floorPlan ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <h1>{floorPlan.name}</h1>
              <span
                className={`floor-plan-status-badge floor-plan-status-badge--${floorPlan.status.toLowerCase()}`}
                role="status"
              >
                {t.status[floorPlan.status]}
              </span>
            </div>
          ) : null}
          {floorPlan?.level ? <p>{floorPlan.level}</p> : null}
          {floorPlan?.description ? <p>{floorPlan.description}</p> : null}
        </div>
      </header>

      {assignError ? (
        <div className="floor-plan-notice" role="alert">
          <p>{t.assignments.error}</p>
          <button type="button" className="button" onClick={() => setAssignError(false)}>
            {t.assignments.dismiss}
          </button>
        </div>
      ) : null}

      {plan.calibrationStatus === 'error' ? (
        <div className="floor-plan-notice" role="alert">
          <p>{t.loadError}</p>
          <button type="button" className="button" onClick={plan.reloadCalibration}>
            {t.retry}
          </button>
        </div>
      ) : null}

      {plan.stateStatus === 'error' ? (
        <div className="floor-plan-notice" role="alert">
          <p>{t.zones.stateError}</p>
          <button type="button" className="button" onClick={plan.reloadState}>
            {t.retry}
          </button>
        </div>
      ) : null}

      {zoneConflictBanner ? (
        <div className="floor-plan-notice" role="alert">
          <p>{t.zones.conflictWarning}</p>
          <button type="button" className="button" onClick={() => { setZoneConflictBanner(false); plan.reloadState() }}>
            {t.retry}
          </button>
        </div>
      ) : null}

      {/* Polls and URL refreshes keep the plan on screen; only a first read shows the workspace skeleton */}
      {!floorPlan && plan.status === 'loading' ? (
        <FloorPlanWorkspaceSkeleton />
      ) : plan.status === 'error' ? (
        <div className="empty-state">
          <p>{t.loadError}</p>
          <button type="button" className="button" onClick={plan.reload}>
            {t.retry}
          </button>
        </div>
      ) : floorPlan ? (
        <>
          {floorPlan.status === 'PENDING' || floorPlan.status === 'PROCESSING' ? (
            <div className="floor-plan-processing-notice" role="status">
              <p>{floorPlan.status === 'PENDING' ? t.pendingMessage : t.processingMessage}</p>
            </div>
          ) : floorPlan.status === 'ERROR' ? (
            <div className="floor-plan-error-banner" role="alert">
              <p>{t.errorMessage}</p>
              {floorPlan.errorReason ? <p><code>{floorPlan.errorReason}</code></p> : null}
            </div>
          ) : (
            <>
              <section
                className={`floor-plan-workspace${showRoster ? ' floor-plan-workspace--roster' : ''}${
                  pinSheet ? ' floor-plan-workspace--sheet' : ''
                }`}
                aria-label={floorPlan.name}
              >
                {isReady ? (
                  <div className="floor-plan-toolbar" role="toolbar" aria-label={t.zones.toolsLabel}>
                    <div className="floor-plan-toolbar__group floor-plan-toolbar__group--pins">
                      <button
                        type="button"
                        className="fp-tool"
                        aria-pressed={addingPin}
                        disabled={!mapInstance}
                        onClick={() => setAddingPin((v) => !v)}
                      >
                        <PinIcon />
                        {t.pins.add}
                      </button>
                    </div>
                    {isReady && mapInstance ? (
                      <ZoneDrawTool
                        map={mapInstance}
                        metersPerPx={metersPerPx}
                        organizationId={orgId}
                        siteId={siteId}
                        floorPlanId={floorPlanId}
                        onZoneCreated={handleZoneCreated}
                        overlayHost={overlayHost}
                      />
                    ) : null}
                    <div className="floor-plan-toolbar__group floor-plan-toolbar__group--end">
                      <button type="button" className="fp-tool" onClick={() => setDownloading(true)}>
                        {t.download.button}
                      </button>
                      <button
                        type="button"
                        className="fp-switch"
                        aria-pressed={pinsVisible}
                        onClick={() => setPinsVisible((v) => !v)}
                      >
                        <span className="fp-switch__track" aria-hidden />
                        {t.pins.toggleVisibility}
                      </button>
                      <button
                        type="button"
                        className="fp-switch"
                        aria-pressed={zonesVisible}
                        onClick={() => setZonesVisible((v) => !v)}
                      >
                        <span className="fp-switch__track" aria-hidden />
                        {t.zones.toggleVisibility}
                      </button>
                    </div>
                  </div>
                ) : null}

                {showRoster ? (
                  <AssignmentPanel
                    organizationId={orgId}
                    siteId={siteId}
                    onDragStart={(res) => setDraggingResource(res)}
                    onDragEnd={() => setDraggingResource(null)}
                  />
                ) : null}

                <div className="floor-plan-canvas">
                  <FloorPlanViewer
                    floorPlan={floorPlan}
                    onMapReady={handleMapReady}
                    onRetry={plan.reload}
                  />
                  {/* Floating cards over the plan (drawing); tools portal into it */}
                  <div ref={setOverlayHost} className="floor-plan-canvas__overlay">
                  </div>
                  {mapInstance ? (
                    <ZoneLayer
                      map={mapInstance}
                      zones={zones}
                      metersPerPx={metersPerPx}
                      visible={zonesVisible}
                      onZoneClick={(zone) => {
                        // While a pin is being placed, a tap on a zone places the pin there
                        if (addingPin) return
                        setPinSheet(null)
                        setSelectedZone(zone)
                      }}
                      onOccupantClick={(zone, occupant) =>
                        // A second click on the same figure closes its bubble
                        setSelectedOccupant((prev) =>
                          prev && occupantAnchorKey(prev.zone, prev.occupant) === occupantAnchorKey(zone, occupant)
                            ? null
                            : { zone, occupant },
                        )
                      }
                      activeOccupantKey={
                        selectedOccupant ? occupantAnchorKey(selectedOccupant.zone, selectedOccupant.occupant) : null
                      }
                      occupants={occupantsByZone}
                      avoidPins={pinsVisible ? shownPins : undefined}
                      dragging={draggingResource !== null || draggingReassign !== null}
                      onDropResource={(zone, resource) => {
                        setDraggingResource(null)
                        saveDrop(
                          () =>
                            createAssignment(orgId, siteId, floorPlanId, zone.id, {
                              membershipId: resource.type === 'membership' ? resource.id : null,
                              crewId: resource.type === 'crew' ? resource.id : null,
                              equipmentId: resource.type === 'equipment' ? resource.id : null,
                            }),
                          plan.reloadState,
                        )
                      }}
                      onReassignDrop={(targetZone, drag) => {
                        setDraggingReassign(null)
                        if (targetZone.id === drag.sourceZoneId) return
                        saveDrop(
                          () => reassignToZone(orgId, siteId, floorPlanId, drag.sourceZoneId, drag.assignmentId, targetZone.id),
                          plan.reloadState,
                        )
                      }}
                    />
                  ) : null}
                  {mapInstance ? (
                    <PinLayer
                      map={mapInstance}
                      pins={shownPins}
                      visible={pinsVisible}
                      selectedId={pinSheet?.kind === 'view' ? pinSheet.pinId : null}
                      draft={pinSheet?.kind === 'create' ? pinSheet : null}
                      labelOf={(pin) => {
                        const name = pin.title ?? t.pins.kind[pin.kind]
                        if (!pin.task) return name
                        return `${name} · ${t.pins.task.linked}: ${t.pins.task.status[pin.task.status]}`
                      }}
                      onPinClick={(pin) => openPin(pin, false)}
                    />
                  ) : null}
                  {mapInstance && addingPin ? (
                    <PinAddTool
                      map={mapInstance}
                      overlayHost={overlayHost}
                      onPlaced={handlePinPlaced}
                      onCancel={() => setAddingPin(false)}
                    />
                  ) : null}
                </div>

                {pinSheet ? (
                  <PinSheet
                    mode={pinSheet}
                    organizationId={orgId}
                    siteId={siteId}
                    floorPlanId={floorPlanId}
                    canManagePlan={canManagePlan}
                    taskAccess={taskAccess}
                    onSaved={(pin) => {
                      pins.upsert(pin)
                      // Assigning an issue also places the person in the pin's zone
                      if (pin.assignee) plan.reloadState()
                      setPinSheet({ kind: 'view', pinId: pin.id })
                    }}
                    onDeleted={(pinId) => {
                      pins.remove(pinId)
                      setPinSheet(null)
                    }}
                    onClose={() => setPinSheet(null)}
                    nameFor={(id) => memberName(id, assignments)}
                  />
                ) : selectedZone ? (
                  <ZonePanel
                    key={selectedZone.id}
                    zone={selectedZone}
                    allZones={zones}
                    organizationId={orgId}
                    siteId={siteId}
                    floorPlanId={floorPlanId}
                    onUpdated={handleZoneUpdated}
                    onDeleted={handleZoneDeleted}
                    onClose={() => setSelectedZone(null)}
                    onConflict={handleZoneConflict}
                    onReassignDragStart={(drag) => setDraggingReassign(drag)}
                    onReassignDragEnd={() => setDraggingReassign(null)}
                    onAssignmentsChanged={plan.reloadState}
                    nameFor={(id) => memberName(id, assignments)}
                  />
                ) : (
                  <PinListPanel
                    pins={shownPins}
                    status={pins.status}
                    zones={zones}
                    filters={pinFilters}
                    onFiltersChange={setPinFilters}
                    onSelect={(pin) => openPin(pin, true)}
                    onRetry={pins.reload}
                  />
                )}
              </section>

              {downloading ? (
                <PlanDownloadDialog
                  organizationId={orgId}
                  siteId={siteId}
                  floorPlanId={floorPlanId}
                  pins={pins.status === 'ready' ? shownPins : null}
                  onClose={() => setDownloading(false)}
                />
              ) : null}

              {selectedOccupant ? (
                <OccupantBubble
                  key={occupantAnchorKey(selectedOccupant.zone, selectedOccupant.occupant)}
                  getAnchor={() => {
                    const key = occupantAnchorKey(selectedOccupant.zone, selectedOccupant.occupant)
                    return (
                      mapInstance
                        ?.getContainer()
                        .querySelector(`[data-occupant-key="${CSS.escape(key)}"]`) ?? null
                    )
                  }}
                  occupant={selectedOccupant.occupant}
                  zone={selectedOccupant.zone}
                  zones={zones}
                  assignments={assignments}
                  onClose={() => setSelectedOccupant(null)}
                />
              ) : null}

            </>
          )}
        </>
      ) : null}
    </div>
  )
}
