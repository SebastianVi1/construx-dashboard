/** Draws the downloadable PDFs with pdf-lib. Imported on demand: it is only needed to download. */
import { degrees, EncryptedPDFError, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib'
import { toWinAnsi, wrapText, type LegendEntry } from './planExport'

/** The plan the markers go on: one page of the uploaded PDF, or the uploaded image. */
export type PlanBase =
  | { kind: 'pdf'; bytes: ArrayBuffer | Uint8Array; pageIndex: number }
  | { kind: 'image'; bytes: ArrayBuffer | Uint8Array; format: 'png' | 'jpg'; width: number; height: number }

export type ExportEntry = LegendEntry & {
  /** Where the pin is, in the coordinates of the PDF page (see `pdfPoint` and `imagePoint`). */
  point: { x: number; y: number }
  /** JPEG thumbnails. */
  photos: Uint8Array[]
}

/** A PDF protected by its author can be shown and downloaded, but not drawn on. */
export class ProtectedPdfError extends Error {
  constructor() {
    super('The PDF is protected')
    this.name = 'ProtectedPdfError'
  }
}

/** An image becomes a page of the size it would have been at 250 DPI, the resolution of PDF plans. */
const POINTS_PER_PIXEL = 72 / 250

/** Where an image plan's pixel (`y` up from the bottom) falls on its page. */
export function imagePoint(x: number, y: number): { x: number; y: number } {
  return { x: x * POINTS_PER_PIXEL, y: y * POINTS_PER_PIXEL }
}

const hex = (value: string) =>
  rgb(...([0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255) as [number, number, number]))

/** The light theme's colours for each pin variant, as on screen. */
const PIN_COLORS: Record<string, ReturnType<typeof rgb>> = {
  'issue-open': hex('c23b3b'),
  'issue-resolved': hex('9a6200'),
  'issue-closed': hex('1f7a4f'),
  photo: hex('2257c9'),
}
const WHITE = rgb(1, 1, 1)
const INK = rgb(0.09, 0.11, 0.15)
const RULE = rgb(0.85, 0.87, 0.9)

/** Letter, the paper used on site. */
const PAGE = { width: 612, height: 792 }
const MARGIN = 40
const TEXT_X = MARGIN + 28
const THUMB = { width: 118, height: 90, gap: 8 }

/** A numbered disc centred on the spot; `rotation` is the page's, so the number reads upright. */
function drawMarker(
  page: PDFPage,
  font: PDFFont,
  entry: Pick<ExportEntry, 'number' | 'variant'>,
  x: number,
  y: number,
  radius: number,
  rotation = 0,
) {
  page.drawCircle({
    x,
    y,
    size: radius,
    color: PIN_COLORS[entry.variant] ?? PIN_COLORS.photo,
    borderColor: WHITE,
    borderWidth: radius * 0.16,
  })
  const label = String(entry.number)
  const size = radius * (label.length > 2 ? 0.8 : 1.05)
  const halfWidth = font.widthOfTextAtSize(label, size) / 2
  const halfHeight = size * 0.36
  const angle = (rotation * Math.PI) / 180
  page.drawText(label, {
    x: x - (halfWidth * Math.cos(angle) - halfHeight * Math.sin(angle)),
    y: y - (halfWidth * Math.sin(angle) + halfHeight * Math.cos(angle)),
    size,
    font,
    color: WHITE,
    rotate: degrees(rotation),
  })
}

async function addPlanPage(document: PDFDocument, base: PlanBase): Promise<PDFPage> {
  if (base.kind === 'image') {
    const image = base.format === 'png' ? await document.embedPng(base.bytes) : await document.embedJpg(base.bytes)
    const size = { width: base.width * POINTS_PER_PIXEL, height: base.height * POINTS_PER_PIXEL }
    const page = document.addPage([size.width, size.height])
    page.drawImage(image, { x: 0, y: 0, ...size })
    return page
  }
  let source: PDFDocument
  try {
    source = await PDFDocument.load(base.bytes)
  } catch (failure) {
    if (failure instanceof EncryptedPDFError) throw new ProtectedPdfError()
    throw failure
  }
  const [page] = await document.copyPages(source, [base.pageIndex])
  return document.addPage(page)
}

/** An image plan as a PDF of its own, with nothing drawn on it. */
export async function buildImagePdf(base: Extract<PlanBase, { kind: 'image' }>): Promise<Uint8Array> {
  const document = await PDFDocument.create()
  await addPlanPage(document, base)
  return document.save()
}

/** The plan's page with a numbered marker per pin, followed by pages that explain each number. */
export async function buildAnnotatedPdf({
  base,
  title,
  subtitle,
  entries,
}: {
  base: PlanBase
  title: string
  subtitle: string
  entries: ExportEntry[]
}): Promise<Uint8Array> {
  const document = await PDFDocument.create()
  const regular = await document.embedFont(StandardFonts.Helvetica)
  const bold = await document.embedFont(StandardFonts.HelveticaBold)

  const plan = await addPlanPage(document, base)
  const box = plan.getCropBox()
  const radius = Math.min(Math.max(Math.min(box.width, box.height) * 0.012, 7), 40)
  const rotation = plan.getRotation().angle
  for (const entry of entries) drawMarker(plan, bold, entry, entry.point.x, entry.point.y, radius, rotation)

  let page = document.addPage([PAGE.width, PAGE.height])
  let y = PAGE.height - MARGIN

  /** Makes room for a block of this height, on a new page if needed. */
  function reserve(height: number) {
    if (y - height >= MARGIN) return
    page = document.addPage([PAGE.width, PAGE.height])
    y = PAGE.height - MARGIN
  }

  function write(text: string, font: PDFFont, size: number, x = TEXT_X) {
    const lines = wrapText(toWinAnsi(text), PAGE.width - MARGIN - x, (line) => font.widthOfTextAtSize(line, size))
    for (const line of lines) {
      reserve(size * 1.4)
      y -= size * 1.4
      page.drawText(line, { x, y, size, font, color: INK })
    }
  }

  write(title, bold, 16, MARGIN)
  write(subtitle, regular, 10, MARGIN)
  y -= 12

  for (const entry of entries) {
    // Keep the number with the start of its text.
    reserve(48)
    drawMarker(page, bold, entry, MARGIN + 10, y - 11, 10)
    write(entry.heading, bold, 11)
    for (const line of entry.lines) write(line, regular, 9.5)

    for (let first = 0; first < entry.photos.length; first += 4) {
      reserve(THUMB.height + 8)
      y -= THUMB.height + 8
      for (const [index, bytes] of entry.photos.slice(first, first + 4).entries()) {
        const image = await document.embedJpg(bytes)
        const fit = image.scaleToFit(THUMB.width, THUMB.height)
        page.drawImage(image, { x: TEXT_X + index * (THUMB.width + THUMB.gap), y, ...fit })
      }
    }

    y -= 10
    page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE.width - MARGIN, y }, thickness: 0.5, color: RULE })
    y -= 8
  }

  return document.save()
}
