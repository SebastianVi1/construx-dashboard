/** Scroll geometry of a horizontal tab row, as the DOM reports it. */
export type TabRowGeometry = { scrollLeft: number; scrollWidth: number; clientWidth: number }

/** Space kept between a revealed tab and the row's edge, so it does not sit flush against the fade. */
export const TAB_REVEAL_MARGIN = 24

/** Sub-pixel scroll positions round to a fraction of a pixel; anything under this counts as at the edge. */
const EDGE_TOLERANCE = 1

/** Which edges of a tab row still hide tabs, so the row can fade out there. */
export function hiddenTabEdges(row: TabRowGeometry): { start: boolean; end: boolean } {
  return {
    start: row.scrollLeft > EDGE_TOLERANCE,
    end: row.scrollLeft + row.clientWidth < row.scrollWidth - EDGE_TOLERANCE,
  }
}

/**
 * The scrollLeft that brings a tab spanning `start` to `end` (in the row's scroll coordinates)
 * into view, with a margin from either edge. A tab already in view leaves the row where it is.
 */
export function revealedScrollLeft(row: Pick<TabRowGeometry, 'scrollLeft' | 'clientWidth'>, start: number, end: number): number {
  if (start < row.scrollLeft + TAB_REVEAL_MARGIN) return Math.max(0, start - TAB_REVEAL_MARGIN)
  if (end > row.scrollLeft + row.clientWidth - TAB_REVEAL_MARGIN) return end - row.clientWidth + TAB_REVEAL_MARGIN
  return row.scrollLeft
}
