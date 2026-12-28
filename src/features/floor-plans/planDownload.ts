/** Gathers what a download needs in the browser and saves it. The plan file comes straight from storage. */
import type { Messages } from '../../i18n'
import { formatMessage } from '../../i18n/format'
import { getFloorPlan, type FloorPlan } from './floorPlansApi'
import { fetchPlanFile, openPdf } from './pdfDocument'
import { PDF_CONTENT_TYPE, pdfPoint } from './pdfPlan'
import { getPin, type Pin } from './pinsApi'
import { legendEntry, mapLimited, numberPins, planFileName, type LegendEntry } from './planExport'
import type { ExportEntry, PlanBase } from './planExportPdf'

/** Photos drawn under one pin; the rest are only counted. */
const MAX_PHOTOS_PER_PIN = 4
const THUMBNAIL_SIDE = 600

type PlanRef = { organizationId: string; siteId: string; floorPlanId: string }

function save(bytes: ArrayBuffer | Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: PDF_CONTENT_TYPE }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  // Some browsers start reading the blob after `click()` returns.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** The plan read again, for a view URL that has not expired while the page was open. */
async function freshPlan({ organizationId, siteId, floorPlanId }: PlanRef) {
  const plan = await getFloorPlan(organizationId, siteId, floorPlanId)
  if (!plan.viewUrl) throw new Error('The plan has no file to download')
  return { plan, url: plan.viewUrl }
}

/** Draws an image (upright, as the browser shows it) onto a canvas and returns it encoded again. */
async function encodeImage(blob: Blob, type: 'image/png' | 'image/jpeg', maxSide = Infinity) {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  const fit = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * fit)
  canvas.height = Math.round(bitmap.height * fit)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const size = { width: bitmap.width, height: bitmap.height }
  bitmap.close()
  const encoded = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85))
  if (!encoded) throw new Error('The image could not be encoded')
  return { bytes: new Uint8Array(await encoded.arrayBuffer()), ...size }
}

async function imageBase(plan: FloorPlan, bytes: ArrayBuffer): Promise<Extract<PlanBase, { kind: 'image' }>> {
  // pdf-lib takes PNG and JPEG only, and ignores a photo's EXIF rotation: encode what the browser shows.
  const format = plan.contentType === 'image/jpeg' ? 'jpg' : 'png'
  const encoded = await encodeImage(
    new Blob([bytes], { type: plan.contentType }),
    format === 'jpg' ? 'image/jpeg' : 'image/png',
  )
  return { kind: 'image', format, ...encoded }
}

/** The plan without pins: an uploaded PDF exactly as it is, or an uploaded image as a PDF. */
export async function downloadCleanPlan(ref: PlanRef): Promise<void> {
  const { plan, url } = await freshPlan(ref)
  const bytes = await fetchPlanFile(url)
  if (plan.contentType === PDF_CONTENT_TYPE) {
    save(bytes, planFileName(plan.name))
    return
  }
  const { buildImagePdf } = await import('./planExportPdf')
  save(await buildImagePdf(await imageBase(plan, bytes)), planFileName(plan.name))
}

/** Thumbnails of a pin's first photos, and what to say about the ones left out. */
async function pinThumbnails(ref: PlanRef, pin: Pin, t: Messages['floorPlans']) {
  if (pin.photoCount === 0) return { photos: [], notes: [] }
  const detail = await getPin(ref.organizationId, ref.siteId, ref.floorPlanId, pin.id)
  const shown = detail.photos.slice(0, MAX_PHOTOS_PER_PIN)
  const read = await Promise.all(
    shown.map(async (photo) => {
      try {
        const response = await fetch(photo.url)
        if (!response.ok) return null
        return (await encodeImage(await response.blob(), 'image/jpeg', THUMBNAIL_SIDE)).bytes
      } catch {
        return null
      }
    }),
  )
  const photos = read.filter((bytes) => bytes !== null)
  const notes: string[] = []
  if (detail.photos.length > shown.length) {
    notes.push(formatMessage(t.download.morePhotos, { count: detail.photos.length - shown.length }))
  }
  if (photos.length < shown.length) {
    notes.push(formatMessage(t.download.photosFailed, { count: shown.length - photos.length }))
  }
  return { photos, notes }
}

/** The plan's page with these pins numbered on it, and pages explaining each one. */
export async function downloadPlanWithPins(
  ref: PlanRef,
  pins: Pin[],
  t: Messages['floorPlans'],
  locale: string,
): Promise<void> {
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  const formatDate = (iso: string) => date.format(new Date(iso))
  const numbered = numberPins(pins)

  const { plan, url } = await freshPlan(ref)
  const bytes = await fetchPlanFile(url)

  let base: PlanBase
  let points: { x: number; y: number }[]
  const { buildAnnotatedPdf, imagePoint } = await import('./planExportPdf')
  if (plan.contentType === PDF_CONTENT_TYPE) {
    // pdf.js takes over the buffer it parses, and pdf-lib still needs the bytes.
    const task = await openPdf(bytes.slice(0))
    try {
      const page = await (await task.promise).getPage(plan.pageNumber)
      points = numbered.map(({ pin }) => pdfPoint(page, pin.x, pin.y))
    } finally {
      await task.destroy()
    }
    base = { kind: 'pdf', bytes, pageIndex: plan.pageNumber - 1 }
  } else {
    points = numbered.map(({ pin }) => imagePoint(pin.x, pin.y))
    base = await imageBase(plan, bytes)
  }

  const entries = await mapLimited(numbered, 4, async (item): Promise<ExportEntry> => {
    const entry: LegendEntry = legendEntry(item, t.pins, formatDate)
    const { photos, notes } = await pinThumbnails(ref, item.pin, t)
    return { ...entry, lines: [...entry.lines, ...notes], photos, point: points[item.number - 1] }
  })

  const document = await buildAnnotatedPdf({
    base,
    title: plan.name,
    subtitle: formatMessage(t.download.generated, { date: formatDate(new Date().toISOString()), count: entries.length }),
    entries,
  })
  save(document, planFileName(plan.name, t.download.pinsSuffix))
}
