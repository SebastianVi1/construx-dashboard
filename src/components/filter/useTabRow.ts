import { useEffect, useRef } from 'react'
import { hiddenTabEdges, revealedScrollLeft } from './tabRow'

/**
 * Keeps a horizontal tab row usable on narrow screens. Each edge that hides tabs gets a fade, so
 * the hidden tabs are visibly there, and the selected tab scrolls into view when it changes (a
 * deep link can open a tab that starts off screen). The edges are data attributes the CSS draws,
 * so scrolling does not re-render the page.
 */
export function useTabRow(selected: string) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const row = ref.current
    if (!row) return
    const mark = () => markEdges(row)
    row.addEventListener('scroll', mark, { passive: true })
    const resize = new ResizeObserver(mark)
    resize.observe(row)
    // Labels gain and lose counts as data loads, which changes the row's width without resizing it.
    const content = new MutationObserver(mark)
    content.observe(row, { childList: true, subtree: true, characterData: true })
    mark()
    return () => {
      row.removeEventListener('scroll', mark)
      resize.disconnect()
      content.disconnect()
    }
  }, [])

  useEffect(() => {
    const row = ref.current
    if (!row) return
    const tab = row.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (tab) {
      const rowBox = row.getBoundingClientRect()
      const tabBox = tab.getBoundingClientRect()
      const start = tabBox.left - rowBox.left + row.scrollLeft
      row.scrollLeft = revealedScrollLeft(row, start, start + tabBox.width)
    }
    markEdges(row)
  }, [selected])

  return ref
}

function markEdges(row: HTMLElement) {
  const { start, end } = hiddenTabEdges(row)
  setFlag(row, 'data-more-start', start)
  setFlag(row, 'data-more-end', end)
}

function setFlag(element: HTMLElement, name: string, on: boolean) {
  if (on) element.setAttribute(name, '')
  else element.removeAttribute(name)
}
