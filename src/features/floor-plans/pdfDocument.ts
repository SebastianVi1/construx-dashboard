/** pdf.js in the browser. Loaded on demand: only PDF plans need it. */

/** Character maps, standard fonts and image decoders, published under this path by `vite.config.ts`. */
const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`

async function importPdfJs() {
  // The legacy build also runs on the older phones used on site.
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs
}

let pdfjs: ReturnType<typeof importPdfJs> | null = null

/** The bytes of a plan file, read straight from storage with its presigned URL. */
export async function fetchPlanFile(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`The plan file answered ${response.status}`)
  return response.arrayBuffer()
}

/**
 * Parses a PDF. pdf.js takes the buffer over, so pass a copy of bytes still needed afterwards. Destroy the returned
 * task when done with the document.
 */
export async function openPdf(data: ArrayBuffer) {
  pdfjs ??= importPdfJs().catch((failure: unknown) => {
    pdfjs = null
    throw failure
  })
  const { getDocument } = await pdfjs
  return getDocument({
    data,
    cMapUrl: `${ASSETS}cmaps/`,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    wasmUrl: `${ASSETS}wasm/`,
  })
}

export type PdfProblem = 'unreadable' | 'password' | 'page'

/** Why a PDF cannot be a floor plan showing `pageNumber`, or null when it can. Checked before uploading it. */
export async function pdfProblem(file: Blob, pageNumber: number): Promise<PdfProblem | null> {
  const task = await openPdf(await file.arrayBuffer())
  try {
    const document = await task.promise
    return pageNumber > document.numPages ? 'page' : null
  } catch (failure) {
    return failure instanceof Error && failure.name === 'PasswordException' ? 'password' : 'unreadable'
  } finally {
    await task.destroy()
  }
}
