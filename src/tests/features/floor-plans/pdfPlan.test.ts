import { describe, expect, it } from 'bun:test'
import { PDFDocument, degrees } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { pdfPoint, planSize, planViewport } from '../../../features/floor-plans/pdfPlan'

/** A one-page PDF made with pdf-lib, read back with pdf.js as the viewer reads it. */
async function pageOf({ rotation = 0, crop }: { rotation?: number; crop?: [number, number, number, number] } = {}) {
  const document = await PDFDocument.create()
  const page = document.addPage([612, 792])
  page.setRotation(degrees(rotation))
  if (crop) page.setCropBox(...crop)
  const task = getDocument({ data: await document.save() })
  return (await task.promise).getPage(1)
}

describe('planSize', () => {
  it('is the page at 250 DPI, which is what saved pins and zones are measured in', async () => {
    expect(planSize(await pageOf())).toEqual({ width: 2125, height: 2750 })
  })

  it('swaps the sides of a page turned a quarter', async () => {
    expect(planSize(await pageOf({ rotation: 90 }))).toEqual({ width: 2750, height: 2125 })
  })

  it('measures the crop box, not the whole sheet', async () => {
    expect(planSize(await pageOf({ crop: [36, 72, 288, 144] }))).toEqual({ width: 1000, height: 500 })
  })
})

describe('pdfPoint', () => {
  const PX = 250 / 72

  it('keeps the bottom-left origin of an upright page', async () => {
    const point = pdfPoint(await pageOf(), 100 * PX, 50 * PX)
    expect(point.x).toBeCloseTo(100, 3)
    expect(point.y).toBeCloseTo(50, 3)
  })

  it('is offset by the crop box', async () => {
    const point = pdfPoint(await pageOf({ crop: [36, 72, 288, 144] }), 0, 0)
    expect(point.x).toBeCloseTo(36, 3)
    expect(point.y).toBeCloseTo(72, 3)
  })

  it('follows the page rotation', async () => {
    // Turned 90 degrees clockwise, the bottom-left of what is shown is the sheet's bottom-right.
    const page = await pageOf({ rotation: 90 })
    const corner = pdfPoint(page, 0, 0)
    expect(corner.x).toBeCloseTo(612, 3)
    expect(corner.y).toBeCloseTo(0, 3)
    const right = pdfPoint(page, 100 * PX, 0)
    expect(right.x).toBeCloseTo(612, 3)
    expect(right.y).toBeCloseTo(100, 3)
  })

  it('agrees with the viewport that draws the page', async () => {
    const page = await pageOf({ rotation: 270 })
    const point = pdfPoint(page, 300, 400)
    const [x, y] = planViewport(page).convertToViewportPoint(point.x, point.y)
    expect(x).toBeCloseTo(300, 3)
    expect(y).toBeCloseTo(planSize(page).height - 400, 3)
  })
})
