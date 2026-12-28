import { useEffect, useRef, useState } from 'react'
import { fetchPlanFile, openPdf } from './pdfDocument'
import { planSize, planViewport } from './pdfPlan'

/** Longest side of a thumbnail, in canvas pixels. */
const MAX_SIDE = 640

/** One thumbnail at a time: each one downloads and parses a whole PDF. */
let queue: Promise<unknown> = Promise.resolve()

async function drawThumbnail(canvas: HTMLCanvasElement, url: string, pageNumber: number, signal: AbortSignal) {
  signal.throwIfAborted()
  const task = await openPdf(await fetchPlanFile(url, signal))
  try {
    const page = await (await task.promise).getPage(pageNumber)
    const { width, height } = planSize(page)
    const zoom = MAX_SIDE / Math.max(width, height)
    canvas.width = Math.ceil(width * zoom)
    canvas.height = Math.ceil(height * zoom)
    await page.render({ canvas, viewport: planViewport(page, zoom) }).promise
  } finally {
    await task.destroy()
  }
}

type PlanThumbnailProps = {
  url: string
  pageNumber: number
  /** Accessible name. */
  name: string
  /** Shown if the page cannot be drawn. */
  failedLabel: string
}

/** The page of a PDF plan, drawn once its card scrolls into view. */
export function PlanThumbnail({ url, pageNumber, name, failedLabel }: PlanThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const abort = new AbortController()
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      queue = queue
        .then(() => drawThumbnail(canvas, url, pageNumber, abort.signal))
        .catch(() => {
          if (!abort.signal.aborted) setFailedUrl(url)
        })
    })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      abort.abort()
    }
  }, [url, pageNumber])

  return (
    <>
      <canvas ref={canvasRef} role="img" aria-label={name} hidden={failedUrl === url} />
      {failedUrl === url ? <span className="floor-plan-card__status">{failedLabel}</span> : null}
    </>
  )
}
