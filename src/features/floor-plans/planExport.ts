/** What the "plan with pins" PDF says, kept apart from how it is drawn. */
import type { Messages } from '../../i18n'
import { formatMessage } from '../../i18n/format'
import { pinVariant } from './pinForm'
import type { Pin } from './pinsApi'

type PinMessages = Messages['floorPlans']['pins']

export type NumberedPin = { number: number; pin: Pin }

/** Pins are numbered in the order they were reported, so a pin keeps its number while none older is left out. */
export function numberPins(pins: Pin[]): NumberedPin[] {
  return [...pins]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .map((pin, index) => ({ number: index + 1, pin }))
}

export type LegendEntry = {
  number: number
  /** As `pinVariant`: picks the marker colour. */
  variant: string
  heading: string
  lines: string[]
}

/** Everything written about one pin beside its number. */
export function legendEntry(
  { number, pin }: NumberedPin,
  t: PinMessages,
  formatDate: (iso: string) => string,
): LegendEntry {
  const lines: string[] = []
  const add = (label: string, value: string) => lines.push(`${label}: ${value}`)
  if (pin.status) add(t.statusLabel, t.status[pin.status])
  if (pin.kind === 'ISSUE') add(t.assigneeLabel, pin.assignee?.fullName ?? (pin.assignee ? t.unknownPerson : t.unassigned))
  add(t.zone, pin.zoneName ?? t.noZone)
  lines.push(formatMessage(t.reportedAt, { date: formatDate(pin.createdAt) }))
  if (pin.description) add(t.descriptionLabel, pin.description)
  if (pin.task) {
    add(t.task.linked, `${pin.task.name} (${t.task.status[pin.task.status]})`)
    if (pin.task.description && pin.task.description !== pin.description) {
      add(t.descriptionLabel, pin.task.description)
    }
  }
  const kind = t.kind[pin.kind]
  return { number, variant: pinVariant(pin), heading: pin.title ? `${kind}: ${pin.title}` : kind, lines }
}

/** Characters of the Windows-1252 table beyond Latin-1, which the standard PDF fonts can also write. */
const WIN_ANSI_EXTRAS = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'

/**
 * Text the standard PDF fonts can write. They fail on anything else, so one emoji in a title would stop the whole
 * export: such characters become `?`. Line breaks are kept.
 */
export function toWinAnsi(text: string): string {
  return Array.from(text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, ' '))
    .map((char) => {
      const code = char.codePointAt(0) ?? 0
      const known =
        char === '\n' || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRAS.includes(char)
      return known ? char : '?'
    })
    .join('')
}

/** Breaks text into lines no wider than `maxWidth`; a single word wider than that is cut. */
export function wrapText(text: string, maxWidth: number, widthOf: (text: string) => number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(' ').filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word
      if (widthOf(joined) <= maxWidth) {
        line = joined
        continue
      }
      if (line) lines.push(line)
      line = ''
      for (const char of word) {
        if (line && widthOf(line + char) > maxWidth) {
          lines.push(line)
          line = ''
        }
        line += char
      }
    }
    lines.push(line)
  }
  return lines
}

/** A download name from a plan name, without what file systems refuse. */
export function planFileName(planName: string, suffix = ''): string {
  const name = planName.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
  return `${name || 'plan'}${suffix}.pdf`
}

/** Runs `work` over the items, at most `limit` at a time, keeping their order in the results. */
export async function mapLimited<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  async function run() {
    while (next < items.length) {
      const index = next++
      results[index] = await work(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
  return results
}
