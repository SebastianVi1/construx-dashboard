import { describe, expect, test } from 'bun:test'
import { hiddenTabEdges, revealedScrollLeft } from '../../../components/filter/tabRow'

describe('hiddenTabEdges', () => {
  test('marks only the end when the row starts at its first tab and runs past the right edge', () => {
    expect(hiddenTabEdges({ scrollLeft: 0, scrollWidth: 500, clientWidth: 300 })).toEqual({ start: false, end: true })
  })

  test('marks only the start once the row is scrolled to its last tab', () => {
    expect(hiddenTabEdges({ scrollLeft: 200, scrollWidth: 500, clientWidth: 300 })).toEqual({ start: true, end: false })
  })

  test('marks both edges while tabs are hidden on either side', () => {
    expect(hiddenTabEdges({ scrollLeft: 100, scrollWidth: 500, clientWidth: 300 })).toEqual({ start: true, end: true })
  })

  test('marks nothing when every tab fits', () => {
    expect(hiddenTabEdges({ scrollLeft: 0, scrollWidth: 300, clientWidth: 300 })).toEqual({ start: false, end: false })
  })

  test('treats a sub-pixel scroll position as the edge', () => {
    expect(hiddenTabEdges({ scrollLeft: 0.5, scrollWidth: 300.5, clientWidth: 300 })).toEqual({ start: false, end: false })
  })
})

describe('revealedScrollLeft', () => {
  test('leaves the row alone when the tab is already comfortably in view', () => {
    expect(revealedScrollLeft({ scrollLeft: 0, clientWidth: 300 }, 100, 200)).toBe(0)
  })

  test('scrolls right just enough to show a tab that starts past the visible edge', () => {
    // The tab ends at 500; the visible right edge keeps a 24px margin, so the row scrolls to 224.
    expect(revealedScrollLeft({ scrollLeft: 0, clientWidth: 300 }, 400, 500)).toBe(224)
  })

  test('scrolls left to a tab that starts before the visible edge, keeping the margin', () => {
    expect(revealedScrollLeft({ scrollLeft: 200, clientWidth: 300 }, 150, 250)).toBe(126)
  })

  test('never scrolls before the first tab', () => {
    expect(revealedScrollLeft({ scrollLeft: 200, clientWidth: 300 }, 0, 100)).toBe(0)
  })
})
