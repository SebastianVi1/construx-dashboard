import { describe, expect, it } from 'bun:test'
import { PDFDocument } from 'pdf-lib'
import {
  buildAnnotatedPdf,
  buildImagePdf,
  imagePoint,
  type ExportEntry,
} from '../../../features/floor-plans/planExportPdf'

/** A 1x1 PNG. */
const PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
  (char) => char.charCodeAt(0),
)

async function threePagePlan() {
  const document = await PDFDocument.create()
  document.addPage([200, 200])
  document.addPage([1000, 700])
  document.addPage([200, 200])
  return document.save()
}

function entry(number: number, lines: string[] = ['Zona: Losa A']): ExportEntry {
  return { number, variant: 'issue-open', heading: `Pin ${number}`, lines, point: { x: 50, y: 60 }, photos: [] }
}

const texts = { title: 'Nivel 1 💧', subtitle: 'Generado' }

describe('buildAnnotatedPdf', () => {
  it('keeps only the page of the plan and adds the explanation after it', async () => {
    const bytes = await buildAnnotatedPdf({
      base: { kind: 'pdf', bytes: await threePagePlan(), pageIndex: 1 },
      entries: [entry(1)],
      ...texts,
    })
    const result = await PDFDocument.load(bytes)
    expect(result.getPageCount()).toBe(2)
    expect(result.getPage(0).getSize()).toEqual({ width: 1000, height: 700 })
    expect(result.getPage(1).getSize()).toEqual({ width: 612, height: 792 })
  })

  it('continues on new pages when the explanations do not fit', async () => {
    const entries = Array.from({ length: 30 }, (_, index) => entry(index + 1, ['uno', 'dos', 'tres 🚧']))
    const bytes = await buildAnnotatedPdf({
      base: { kind: 'pdf', bytes: await threePagePlan(), pageIndex: 0 },
      entries,
      ...texts,
    })
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(2)
  })

  it('draws on an image plan sized as it would be at 250 DPI', async () => {
    const bytes = await buildAnnotatedPdf({
      base: { kind: 'image', bytes: PNG, format: 'png', width: 2500, height: 1000 },
      entries: [entry(1)],
      ...texts,
    })
    expect((await PDFDocument.load(bytes)).getPage(0).getSize()).toEqual({ width: 720, height: 288 })
    expect(imagePoint(2500, 1000)).toEqual({ x: 720, y: 288 })
  })
})

describe('buildImagePdf', () => {
  it('wraps an image plan in a single page', async () => {
    const bytes = await buildImagePdf({ kind: 'image', bytes: PNG, format: 'png', width: 100, height: 100 })
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1)
  })
})
