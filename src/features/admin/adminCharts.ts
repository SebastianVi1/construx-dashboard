/** A count or amount axis from 0: `top` and every tick are round numbers, and counts never get half steps. */
export function countAxis(peak: number): { top: number; ticks: number[] } {
  const rough = Math.max(peak, 1) / 4
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = Math.max(1, [1, 2, 5, 10].map((factor) => factor * magnitude).find((candidate) => candidate >= rough)!)
  const top = Math.max(1, Math.ceil(peak / step)) * step
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step) }
}

/** Which of `count` columns carry an axis label: evenly spaced, the last one included, at most `most`. */
export function labelledColumns(count: number, most = 6): Set<number> {
  const every = Math.max(1, Math.ceil(count / most))
  const labelled = new Set<number>()
  for (let index = count - 1; index >= 0; index -= every) labelled.add(index)
  return labelled
}

/** `part` of `whole` as a whole percent; null when there is nothing to divide. */
export function sharePercent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null
}
