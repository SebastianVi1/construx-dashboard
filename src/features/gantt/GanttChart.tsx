import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { FilterTabs } from '../../components/filter'
import { ConfirmDialog } from '../../components/modal'
import { formatMessage, intlLocales, useLocale } from '../../i18n'
import type { Goal } from '../goals/goalsApi'
import {
  clampPhaseResize,
  clampTaskMove,
  clampTaskResize,
  createClickGuard,
  pxToDays,
  shiftInstant,
  type Edge,
} from './drag'
import { rowDelay, type GanttRow, type PhaseRow, type TaskRow } from './ganttRows'
import {
  barPosition,
  buildRange,
  chartWidth,
  coversDay,
  dayScale,
  endsAfterSite,
  siteWindow,
  ticks,
  xOf,
  zooms,
  type Dated,
  type SiteDates,
  type Zoom,
} from './timeline'
import { barInk } from './barColor'
import './gantt.css'

/** What a finished drag asks the page to save. */
export type Reschedule =
  | { kind: 'task'; row: TaskRow; startAt: string; dueAt: string }
  | { kind: 'shift'; row: PhaseRow; days: number }
  | { kind: 'phase'; row: PhaseRow; startAt: string; dueAt: string }

type GanttChartProps = {
  rows: GanttRow[]
  site: SiteDates
  today: Date
  /** MANAGE_ACTIVITY and ASSIGN_ACTIVITY: each phase row offers "Add task". */
  canAddTask: boolean
  /** The viewer may open this bar's edit dialog. */
  canOpen: (row: GanttRow) => boolean
  onAddTask: (goal: Goal) => void
  onOpen: (row: GanttRow) => void
  /** Saves the new dates; the bar holds its preview until it settles, then follows the data. */
  onReschedule: (change: Reschedule) => Promise<void>
  /** The page's primary action, shown at the end of the toolbar. */
  action?: ReactNode
}

type Mode = 'move' | Edge

/** `pending`: released, waiting for the confirmation and then the save. */
type Drag = { row: GanttRow; mode: Mode; originX: number; days: number; moved: boolean; pending: boolean; saving?: boolean }

/** Pointer travel below this is a click, not a drag. */
const CLICK_SLOP_PX = 4

/** How long the tasks running today stay lit after "Hoy" brings them into view. */
const LIT_MS = 3000

function rowKey(row: GanttRow): string {
  return `${row.kind}-${row.id}`
}

/** Scrolls the page only when the row is outside the window, centring it vertically. */
function revealVertically(row: HTMLElement | undefined, behavior: ScrollBehavior) {
  if (!row) return
  const rect = row.getBoundingClientRect()
  if (rect.top >= 0 && rect.bottom <= window.innerHeight) return
  window.scrollBy({ top: rect.top - (window.innerHeight - rect.height) / 2, behavior })
}

/** Days the drag really moves, after the same clamps the server applies. */
function clampedDays(row: GanttRow, mode: Mode, days: number): number {
  if (row.kind === 'task') {
    return mode === 'move' ? clampTaskMove(row, row.goal, days) : clampTaskResize(row, row.goal, mode, days)
  }
  return mode === 'move' ? days : clampPhaseResize(row, row.tasks, mode, days)
}

/** Dates a row shows while a drag is in progress; tasks follow a moved phase. */
function previewDates(row: GanttRow, drag: Drag | null): Dated {
  const dates = { startAt: row.startAt, dueAt: row.dueAt }
  if (!drag || drag.days === 0) return dates
  const followsPhase = drag.row.kind === 'phase' && drag.mode === 'move' && row.kind === 'task' && row.goal.id === drag.row.id
  if (drag.row.id !== row.id && !followsPhase) return dates
  const mode = followsPhase ? 'move' : drag.mode
  return {
    startAt: mode === 'end' ? dates.startAt : shiftInstant(dates.startAt, drag.days),
    dueAt: mode === 'start' ? dates.dueAt : shiftInstant(dates.dueAt, drag.days),
  }
}

/**
 * The schedule of a site: one bold row per phase with its tasks beneath, bars
 * from start day to due day. Managers drag a bar to move it and its ends to
 * change one date, snapped to days; a click (or Enter) opens its dialog.
 */
export function GanttChart({
  rows,
  site,
  today,
  canAddTask,
  canOpen,
  onAddTask,
  onOpen,
  onReschedule,
  action,
}: GanttChartProps) {
  const { messages: m, locale } = useLocale()
  const t = m.gantt
  const intl = intlLocales[locale]
  const [zoom, setZoom] = useState<Zoom>('week')
  const [drag, setDrag] = useState<Drag | null>(null)
  const clicks = useRef(createClickGuard())
  const scroll = useRef<HTMLDivElement>(null)
  const todayLine = useRef<HTMLSpanElement>(null)
  const [litRows, setLitRows] = useState<string[]>([])

  useEffect(() => {
    if (litRows.length === 0) return
    const timer = window.setTimeout(() => setLitRows([]), LIT_MS)
    return () => window.clearTimeout(timer)
  }, [litRows])

  const range = buildRange(
    rows.filter((row) => row.kind === 'phase'),
    site,
    today,
  )
  const width = chartWidth(range, zoom)
  const frame = siteWindow(site, range, zoom)
  const todayX = xOf(today.getTime(), range, zoom)
  const dayFormat = new Intl.DateTimeFormat(intl, { month: 'short', day: 'numeric', year: 'numeric' })
  const dayText = (instant: string) => dayFormat.format(new Date(instant))
  const canDragAny = rows.some((row) => row.canDrag)
  const canEditAny = rows.some((row) => row.kind === 'phase' && canOpen(row))

  function pointerDown(event: PointerEvent<HTMLElement>, row: GanttRow) {
    if (!row.canDrag || event.button !== 0 || drag?.pending) return
    clicks.current.press()
    const edge = (event.target as HTMLElement).dataset.edge as Edge | undefined
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ row, mode: edge ?? 'move', originX: event.clientX, days: 0, moved: false, pending: false })
  }

  function pointerMove(event: PointerEvent<HTMLElement>) {
    if (!drag || drag.pending) return
    const dx = event.clientX - drag.originX
    const moved = drag.moved || Math.abs(dx) > CLICK_SLOP_PX
    setDrag({ ...drag, moved, days: clampedDays(drag.row, drag.mode, pxToDays(dx, zoom)) })
  }

  function pointerUp() {
    if (!drag || drag.pending) return
    if (!drag.moved) {
      setDrag(null)
      return
    }
    clicks.current.dragged()
    setDrag(drag.days === 0 ? null : { ...drag, pending: true })
  }

  async function save(released: Drag) {
    const dates = previewDates(released.row, released)
    const row = released.row
    setDrag({ ...released, saving: true })
    try {
      if (row.kind === 'task') await onReschedule({ kind: 'task', row, ...dates })
      else if (released.mode === 'move') await onReschedule({ kind: 'shift', row, days: released.days })
      else await onReschedule({ kind: 'phase', row, ...dates })
    } finally {
      setDrag(null)
    }
  }

  function delayText(days: number): string {
    return formatMessage(days === 1 ? t.delayOne : t.delayMany, { days: String(days) })
  }

  function confirmation(released: Drag) {
    const { row, mode, days } = released
    const dates = previewDates(row, released)
    const range = (value: Dated) => `${dayText(value.startAt)} – ${dayText(value.dueAt)}`
    const change = formatMessage(Math.abs(days) === 1 ? t.changeOne : t.changeMany, {
      days: `${days > 0 ? '+' : ''}${days}`,
    })
    return (
      <ConfirmDialog
        title={t.confirm.title}
        body={formatMessage(t.confirm.body, { name: row.label })}
        confirmLabel={t.confirm.accept}
        pendingLabel={t.confirm.pending}
        cancelLabel={t.confirm.cancel}
        confirmTone="primary"
        error={null}
        onConfirm={() => save(released)}
        // Once confirmed the save cannot be taken back, so closing no longer snaps the bar.
        onClose={() => setDrag((current) => (current?.saving ? current : null))}
      >
        <dl className="gantt-change">
          <dt>{t.confirm.before}</dt>
          <dd className="data-mono">{range(row)}</dd>
          <dt>{t.confirm.after}</dt>
          <dd className="data-mono">{range(dates)}</dd>
          <dt>{t.confirm.change}</dt>
          <dd>{change}</dd>
        </dl>
        {row.kind === 'phase' && mode === 'move' && row.tasks.length > 0 ? (
          <p>
            {formatMessage(row.tasks.length === 1 ? t.confirm.movesOne : t.confirm.movesMany, {
              count: String(row.tasks.length),
            })}
          </p>
        ) : null}
      </ConfirmDialog>
    )
  }

  /**
   * Scrolls the chart sideways so today's day sits in the middle of the visible area,
   * lights the tasks that run today, and brings the first of them into view if it is
   * below or above the window.
   */
  function focusToday() {
    const box = scroll.current
    const line = todayLine.current
    if (!box || !line) return
    const offset = line.getBoundingClientRect().left - box.getBoundingClientRect().left
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const behavior: ScrollBehavior = reduceMotion ? 'auto' : 'smooth'
    box.scrollTo({ left: box.scrollLeft + offset - box.clientWidth / 2, behavior })
    const runsToday = (row: GanttRow) => row.kind === 'task' && coversDay(row, today)
    setLitRows(rows.filter(runsToday).map(rowKey))
    const first = rows.findIndex(runsToday)
    if (first >= 0) revealVertically(box.querySelectorAll<HTMLElement>('.gantt__row')[first], behavior)
  }

  function click(row: GanttRow, detail: number) {
    if (clicks.current.swallow(detail)) return
    if (canOpen(row)) onOpen(row)
  }

  function bar(row: GanttRow) {
    const dates = previewDates(row, drag)
    const position = barPosition(dates.startAt, dates.dueAt, range, zoom)
    const delay = rowDelay(row, dates.dueAt, today)
    const late = delay > 0 ? delayText(delay) : null
    const name =
      row.kind === 'phase'
        ? formatMessage(t.phaseBar, { name: row.label, start: dayText(dates.startAt), due: dayText(dates.dueAt) })
        : formatMessage(t.taskBar, {
            name: row.label,
            status: m.tasks.status[row.status],
            start: dayText(dates.startAt),
            due: dayText(dates.dueAt),
          })
    const label = late ? `${name}, ${late}` : name
    const done = row.kind === 'task' ? row.status === 'DONE' : row.goal.completed
    const delayBar = late ? (
      <span
        className="gantt__delay"
        data-done={done ? 'true' : undefined}
        style={{ left: position.left + position.width, width: delay * dayScale[zoom] }}
        title={label}
        aria-hidden="true"
      >
        <span className="gantt__delay-days data-mono">{late}</span>
      </span>
    ) : null
    const active = drag?.row.id === row.id
    const color = row.kind === 'phase' ? row.goal.color : row.task.color
    const style = { left: position.left, width: position.width, '--bar-color': color ?? undefined } as CSSProperties
    const data = {
      'data-ink': color ? barInk(color) : undefined,
      'data-kind': row.kind,
      'data-status': row.kind === 'task' ? row.status : row.goal.completed ? 'DONE' : undefined,
      'data-late': row.kind === 'phase' && endsAfterSite(dates, site) ? 'true' : undefined,
      'data-draggable': row.canDrag ? 'true' : undefined,
      'data-active': active && drag?.moved ? 'true' : undefined,
      'data-lit': litRows.includes(rowKey(row)) ? 'true' : undefined,
      'data-pending': active && drag?.pending ? 'true' : undefined,
    }
    const content = (
      <>
        {row.kind === 'task' ? (
          <span className="gantt__bar-text">
            {row.status === 'DONE' ? <span className="gantt__done-mark">✓</span> : null}
            {row.label}
          </span>
        ) : null}
        {row.canDrag ? (
          <>
            <span className="gantt__handle" data-edge="start" />
            <span className="gantt__handle" data-edge="end" />
          </>
        ) : null}
        {active && drag?.moved ? (
          <span className="gantt__drag-tag data-mono">
            {dayText(dates.startAt)} – {dayText(dates.dueAt)}
          </span>
        ) : null}
      </>
    )
    if (!row.canDrag && !canOpen(row)) {
      return (
        <>
          {delayBar}
          <span className="gantt__bar" style={style} {...data} tabIndex={0} role="img" aria-label={label} title={label}>
            {content}
          </span>
        </>
      )
    }
    return (
      <>
        {delayBar}
        <button
          type="button"
          className="gantt__bar"
          style={style}
          {...data}
          aria-label={label}
          title={label}
          onPointerDown={(event) => pointerDown(event, row)}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={() => setDrag(null)}
          onClick={(event) => click(row, event.detail)}
        >
          {content}
        </button>
      </>
    )
  }

  const sheetStyle = { '--gantt-width': `${width}px` } as CSSProperties
  const gridTicks = ticks(range, zoom, intl)

  return (
    <div className="gantt">
      <div className="gantt__toolbar">
        <FilterTabs
          label={t.zoomLabel}
          options={zooms.map((value) => ({ value, label: t.zoom[value] }))}
          value={zoom}
          onChange={setZoom}
        />
        {action}
      </div>

      <ul className="gantt__legend" aria-label={t.legendLabel}>
        <li>
          <span className="gantt__swatch" data-kind="phase" aria-hidden="true" />
          {t.phase}
        </li>
        {(['TODO', 'IN_PROGRESS', 'DONE'] as const).map((status) => (
          <li key={status}>
            <span className="gantt__swatch" data-kind="task" data-status={status} aria-hidden="true">
              {status === 'DONE' ? '✓' : null}
            </span>
            {m.tasks.status[status]}
          </li>
        ))}
        {frame ? (
          <li>
            <span className="gantt__swatch" data-kind="frame" aria-hidden="true" />
            {t.siteWindow}
          </li>
        ) : null}
        <li>
          <span className="gantt__swatch" data-kind="delay" aria-hidden="true" />
          {t.delay}
        </li>
        <li>
          <span className="gantt__swatch" data-kind="today" aria-hidden="true" />
          {t.today}
        </li>
      </ul>
      <p className="gantt__hint">{canDragAny ? `${t.manageHint} ${t.colorHint}` : canEditAny ? `${t.editHint} ${t.colorHint}` : t.viewHint}</p>

      <div className="gantt__scroll" ref={scroll}>
        <div className="gantt__sheet" style={sheetStyle}>
          <div className="gantt__head">
            <div className="gantt__corner">{t.nameColumn}</div>
            <div className="gantt__scale">
              {gridTicks.map((tick) => (
                <span key={tick.left} className="gantt__tick data-mono" style={{ left: tick.left }} aria-hidden="true">
                  {tick.label}
                </span>
              ))}
              {frame && site.startDate ? (
                <span className="gantt__flag" data-edge="start" style={{ left: frame.left }}>
                  {t.siteStart}
                </span>
              ) : null}
              {frame && site.expectedEndDate ? (
                <span className="gantt__flag" data-edge="end" style={{ left: frame.left + frame.width }}>
                  {t.siteEnd}
                </span>
              ) : null}
              <button
                type="button"
                className="gantt__flag"
                data-edge="today"
                style={{ left: todayX }}
                title={t.focusToday}
                aria-label={t.focusToday}
                onClick={focusToday}
              >
                {t.today}
              </button>
            </div>
          </div>

          <div className="gantt__body">
            <div className="gantt__plot" aria-hidden="true">
              {gridTicks.map((tick) => (
                <span key={tick.left} className="gantt__gridline" style={{ left: tick.left }} />
              ))}
              {frame ? <span className="gantt__window" style={{ left: frame.left, width: frame.width }} /> : null}
              <span className="gantt__today" ref={todayLine} style={{ left: todayX }} />
            </div>
            <ol className="gantt__rows">
              {rows.map((row) => (
                <li key={rowKey(row)} className="gantt__row" data-kind={row.kind}>
                  <div className="gantt__name">
                    <span className="gantt__label" title={row.label}>
                      {row.label}
                    </span>
                    {row.kind === 'phase' && endsAfterSite(row, site) ? (
                      <span
                        className="badge"
                        data-tone="warning"
                        title={formatMessage(t.endsAfterSiteLabel, { name: row.label })}
                      >
                        {t.endsAfterSite}
                      </span>
                    ) : null}
                    {row.kind === 'phase' && canAddTask ? (
                      <button
                        type="button"
                        className="task-link gantt__add"
                        data-tour="task-create"
                        aria-label={formatMessage(m.tasks.addLabel, { phase: row.label })}
                        onClick={() => onAddTask(row.goal)}
                      >
                        + {m.tasks.add}
                      </button>
                    ) : null}
                  </div>
                  <div className="gantt__track">{bar(row)}</div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
      {drag?.pending ? confirmation(drag) : null}
    </div>
  )
}
