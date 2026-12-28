import L from 'leaflet'
import type { PDFPageProxy, RenderTask } from 'pdfjs-dist'
import { planSize, planViewport } from './pdfPlan'

/** Longest side of the canvas that holds the whole page; phones refuse much bigger ones. */
const MAX_BASE_SIDE = 4096
/** Pixels of the canvas that redraws what is on screen. */
const MAX_DETAIL_PIXELS = 8_000_000
const REDRAW_DELAY_MS = 150
/** Below the overlay pane, where zones are drawn, and the marker pane, where pins are. */
const PANE = 'plan'

/** A canvas placed over plan coordinates, moving and zooming like a Leaflet image overlay. */
class CanvasOverlay extends L.ImageOverlay {
  constructor(canvas: HTMLCanvasElement, bounds: L.LatLngBoundsExpression) {
    // Leaflet keeps whatever it is given as the "url"; _initImage below uses it as the element.
    super(canvas as unknown as string, bounds, { pane: PANE })
  }

  _initImage() {
    const overlay = this as unknown as { _url: HTMLCanvasElement; _image: HTMLCanvasElement; _zoomAnimated: boolean }
    overlay._image = overlay._url
    overlay._image.classList.add('leaflet-image-layer')
    if (overlay._zoomAnimated) overlay._image.classList.add('leaflet-zoom-animated')
  }
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(width))
  canvas.height = Math.max(1, Math.ceil(height))
  return canvas
}

/**
 * Draws a PDF page under a `CRS.Simple` map in plan pixels. One canvas holds the whole page; after each move or
 * zoom that needs more sharpness, a second one redraws only the part on screen, so memory stays bounded however
 * far the plan is zoomed.
 */
export function addPdfPlanLayer(map: L.Map, page: PDFPageProxy) {
  const { width, height } = planSize(page)
  if (!map.getPane(PANE)) {
    const pane = map.createPane(PANE)
    pane.style.zIndex = '350'
    pane.style.pointerEvents = 'none'
  }

  const baseZoom = Math.min(1, MAX_BASE_SIDE / Math.max(width, height))
  let detail: CanvasOverlay | null = null
  let task: RenderTask | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let removed = false

  function clearDetail() {
    detail?.remove()
    detail = null
  }

  async function drawDetail() {
    task?.cancel()
    const zoom = 2 ** map.getZoom() * Math.min(window.devicePixelRatio || 1, 2)
    const view = map.getBounds()
    const left = Math.max(0, view.getWest())
    const right = Math.min(width, view.getEast())
    const bottom = Math.max(0, view.getSouth())
    const top = Math.min(height, view.getNorth())
    if (zoom <= baseZoom || right <= left || top <= bottom) {
      clearDetail()
      return
    }
    const fit = Math.min(1, Math.sqrt(MAX_DETAIL_PIXELS / ((right - left) * (top - bottom) * zoom * zoom)))
    const sharpness = zoom * fit
    const canvas = canvasOf((right - left) * sharpness, (top - bottom) * sharpness)
    const current = page.render({
      canvas,
      viewport: planViewport(page, sharpness, -left * sharpness, -(height - top) * sharpness),
    })
    task = current
    try {
      await current.promise
    } catch {
      // Cancelled by a later move, or not drawable: the base canvas stays on screen.
      return
    }
    if (removed || task !== current) return
    clearDetail()
    detail = new CanvasOverlay(canvas, [
      [bottom, left],
      [top, right],
    ]).addTo(map)
  }

  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(() => void drawDetail(), REDRAW_DELAY_MS)
  }

  const baseCanvas = canvasOf(width * baseZoom, height * baseZoom)
  const baseTask = page.render({ canvas: baseCanvas, viewport: planViewport(page, baseZoom) })
  let base: CanvasOverlay | null = null

  const ready = baseTask.promise.then(() => {
    if (removed) return
    base = new CanvasOverlay(baseCanvas, [
      [0, 0],
      [height, width],
    ]).addTo(map)
    map.on('moveend resize', schedule)
    schedule()
  })

  return {
    size: { width, height },
    /** Settles when the whole page is on the map. */
    ready,
    /** Call before the map is removed. */
    remove() {
      removed = true
      clearTimeout(timer)
      map.off('moveend resize', schedule)
      baseTask.cancel()
      task?.cancel()
      clearDetail()
      base?.remove()
    },
  }
}
