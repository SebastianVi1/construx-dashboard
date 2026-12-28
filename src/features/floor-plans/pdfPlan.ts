import type { PDFPageProxy } from 'pdfjs-dist'

/**
 * Pins, zones and the scale of a plan are kept in pixels of its page drawn at 250 DPI, `x` to the right and `y` up
 * from the bottom edge. The server rendered those pixels before the viewer drew the PDF itself, so these numbers
 * must not change: everything already saved is placed by them.
 */
const PIXELS_PER_POINT = 250 / 72

export const PDF_CONTENT_TYPE = 'application/pdf'

/** The page as pdf.js draws it at `zoom` screen pixels per plan pixel, shifted by the offsets. */
export function planViewport(page: PDFPageProxy, zoom = 1, offsetX = 0, offsetY = 0) {
  // pdf.js also multiplies by the page's UserUnit; the pixels plans are kept in do not.
  return page.getViewport({ scale: (PIXELS_PER_POINT * zoom) / page.userUnit, offsetX, offsetY })
}

/** Width and height of the page in plan pixels, after its crop box and rotation. */
export function planSize(page: PDFPageProxy): { width: number; height: number } {
  const viewport = planViewport(page)
  return { width: Math.max(1, Math.floor(viewport.width)), height: Math.max(1, Math.floor(viewport.height)) }
}

/** Where a plan pixel is in the PDF's own coordinates, which is where an export draws its marker. */
export function pdfPoint(page: PDFPageProxy, x: number, y: number): { x: number; y: number } {
  const [pdfX, pdfY] = planViewport(page).convertToPdfPoint(x, planSize(page).height - y)
  return { x: pdfX, y: pdfY }
}
