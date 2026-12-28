import { useEffect, useEffectEvent, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useLocale } from '../../i18n'
import type { FloorPlan } from './floorPlansApi'
import { fetchPlanFile, openPdf } from './pdfDocument'
import { PDF_CONTENT_TYPE, planSize } from './pdfPlan'
import { addPdfPlanLayer } from './pdfPlanLayer'

interface FloorPlanViewerProps {
  floorPlan: FloorPlan
  onMapReady?: (map: L.Map) => void
  /** Read the plan again for a fresh view URL after it failed to load. */
  onRetry?: () => void
}

type ViewState = 'loading' | 'ready' | 'error'

/** What one drawing of the plan was started from. */
type Source = { id: string; url: string | null }

function createMap(container: HTMLDivElement): L.Map {
  return L.map(container, { crs: L.CRS.Simple, minZoom: -4, maxZoom: 4, zoomControl: false })
}

/** CRS.Simple: y axis is inverted, origin at bottom-left. */
function boundsOf(width: number, height: number): L.LatLngBoundsExpression {
  return [
    [0, 0],
    [height, width],
  ]
}

/** Draws an image plan into the container; resolves with its map once the image has arrived. */
function drawImage(container: HTMLDivElement, url: string) {
  let map: L.Map | null = null
  let cancelled = false
  const ready = new Promise<L.Map>((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      if (cancelled) return
      const bounds = boundsOf(img.naturalWidth, img.naturalHeight)
      map = createMap(container)
      L.imageOverlay(url, bounds).addTo(map)
      map.fitBounds(bounds)
      resolve(map)
    }
    img.onerror = () => reject(new Error('The plan image could not be loaded'))
    img.src = url
  })
  return {
    ready,
    remove() {
      cancelled = true
      map?.remove()
    },
  }
}

/** Draws one page of a PDF plan from the uploaded file itself. */
function drawPdf(container: HTMLDivElement, url: string, pageNumber: number) {
  const abort = new AbortController()
  let dispose = () => {}
  const ready = (async () => {
    const task = await openPdf(await fetchPlanFile(url, abort.signal))
    dispose = () => void task.destroy()
    // Removed while the reader was loading: nobody else will destroy this task.
    if (abort.signal.aborted) dispose()
    abort.signal.throwIfAborted()
    const page = await (await task.promise).getPage(pageNumber)
    abort.signal.throwIfAborted()
    const map = createMap(container)
    const { width, height } = planSize(page)
    map.fitBounds(boundsOf(width, height))
    const layer = addPdfPlanLayer(map, page)
    dispose = () => {
      layer.remove()
      map.remove()
      void task.destroy()
    }
    await layer.ready
    return map
  })()
  return {
    ready,
    remove() {
      abort.abort()
      dispose()
    },
  }
}

/**
 * Leaflet CRS.Simple viewer for a floor plan in plan pixels: an image, or a page of a PDF. Keeping the URL fresh is
 * `useFloorPlan`'s job; this component still speaks up while the plan is on its way and when it cannot be loaded,
 * so the canvas is never left as an empty blue sheet.
 */
export function FloorPlanViewer({ floorPlan, onMapReady, onRetry }: FloorPlanViewerProps) {
  const { messages: m } = useLocale()
  const t = m.floorPlans
  const containerRef = useRef<HTMLDivElement>(null)
  const [attempt, setAttempt] = useState(0)
  const [source, setSource] = useState<Source>({ id: floorPlan.id, url: floorPlan.viewUrl })
  // The outcome belongs to the source and attempt it was measured for: a new one starts as "loading" on its own.
  const [result, setResult] = useState<{ source: Source; attempt: number; kind: ViewState } | null>(null)
  const state: ViewState =
    result?.source === source && result.attempt === attempt ? result.kind : source.url ? 'loading' : 'error'

  // A renewed URL is taken only when nothing could be drawn: a plan on screen is not downloaded again.
  const renewed = source.url !== floorPlan.viewUrl && (!source.url || state === 'error')
  if (source.id !== floorPlan.id || renewed) setSource({ id: floorPlan.id, url: floorPlan.viewUrl })

  const draw = useEffectEvent((container: HTMLDivElement, url: string) =>
    floorPlan.contentType === PDF_CONTENT_TYPE
      ? drawPdf(container, url, floorPlan.pageNumber)
      : drawImage(container, url),
  )
  const mapReady = useEffectEvent((map: L.Map) => {
    L.control.zoom({ position: 'topright' }).addTo(map)
    onMapReady?.(map)
  })

  useEffect(() => {
    const container = containerRef.current
    if (!source.url || !container) return

    // A re-render, a retry or StrictMode's double effect may replace this run.
    let cancelled = false
    const drawing = draw(container, source.url)
    drawing.ready.then(
      (map) => {
        if (cancelled) return
        setResult({ source, attempt, kind: 'ready' })
        mapReady(map)
      },
      () => {
        if (!cancelled) setResult({ source, attempt, kind: 'error' })
      },
    )

    return () => {
      cancelled = true
      drawing.remove()
    }
  }, [source, attempt])

  return (
    <div className="floor-plan-viewer">
      <div ref={containerRef} className="floor-plan-viewer__map" />
      {state === 'ready' ? null : (
        <div className="floor-plan-viewer__state" role={state === 'error' ? 'alert' : 'status'}>
          {state === 'error' ? (
            <>
              <p>{t.viewError}</p>
              {onRetry ? (
                <button
                  type="button"
                  className="button"
                  onClick={() => {
                    // Ask for the image again, even when the address is the same one that failed.
                    setAttempt((value) => value + 1)
                    onRetry()
                  }}
                >
                  {t.retry}
                </button>
              ) : null}
            </>
          ) : (
            <>
              <span className="floor-plan-viewer__spinner" aria-hidden="true" />
              <p>{t.preparingView}</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
