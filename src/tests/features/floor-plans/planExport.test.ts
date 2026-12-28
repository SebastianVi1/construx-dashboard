import { describe, expect, it } from 'bun:test'
import { messages } from '../../../i18n'
import type { Pin } from '../../../features/floor-plans/pinsApi'
import {
  legendEntry,
  mapLimited,
  numberPins,
  planFileName,
  toWinAnsi,
  wrapText,
} from '../../../features/floor-plans/planExport'

function pin(overrides: Partial<Pin> = {}): Pin {
  return {
    id: 'a',
    floorPlanId: 'fp1',
    kind: 'ISSUE',
    x: 1,
    y: 1,
    title: 'Grieta en muro',
    description: 'Junto a la ventana',
    status: 'OPEN',
    assignee: { membershipId: 'm1', fullName: 'Ana Pérez' },
    createdBy: { membershipId: 'm2', fullName: 'Luis' },
    zoneId: 'z1',
    zoneName: 'Losa A',
    photoCount: 0,
    coverUrl: null,
    version: 0,
    createdAt: '2026-11-02T10:00:00Z',
    resolvedAt: null,
    closedAt: null,
    task: null,
    can: { edit: false, assign: false, resolve: false, close: false, reopen: false, delete: false },
    ...overrides,
  }
}

const date = () => '2 nov 2026'
const es = messages.es.floorPlans.pins

describe('numberPins', () => {
  it('numbers pins from the oldest', () => {
    const numbered = numberPins([pin({ id: 'new', createdAt: '2026-11-05T00:00:00Z' }), pin({ id: 'old' })])
    expect(numbered.map(({ number, pin }) => [number, pin.id])).toEqual([
      [1, 'old'],
      [2, 'new'],
    ])
  })
})

describe('legendEntry', () => {
  it('explains an issue and its task, each with its own state', () => {
    const entry = legendEntry(
      {
        number: 3,
        pin: pin({
          task: { id: 't', goalId: 'g', goalName: 'Obra', name: 'Resanar', description: 'Usar mortero', status: 'IN_PROGRESS' },
        }),
      },
      es,
      date,
    )
    expect(entry.variant).toBe('issue-open')
    expect(entry.heading).toBe(`${es.kind.ISSUE}: Grieta en muro`)
    const text = entry.lines.join('\n')
    expect(text).toContain(es.status.OPEN)
    expect(text).toContain('Ana Pérez')
    expect(text).toContain('Losa A')
    expect(text).toContain('Junto a la ventana')
    expect(text).toContain(`Resanar (${es.task.status.IN_PROGRESS})`)
    expect(text).toContain('Usar mortero')
  })

  it('gives a progress photo no status and nobody assigned', () => {
    const entry = legendEntry(
      { number: 1, pin: pin({ kind: 'PHOTO', status: null, assignee: null, title: null, description: null, zoneName: null }) },
      es,
      date,
    )
    expect(entry.heading).toBe(es.kind.PHOTO)
    expect(entry.variant).toBe('photo')
    expect(entry.lines).toHaveLength(2)
    expect(entry.lines[0]).toContain(es.noZone)
  })
})

describe('toWinAnsi', () => {
  it('keeps Spanish text, also when it arrives decomposed', () => {
    expect(toWinAnsi('¿Niño? “Añadir” – 3 €'.normalize('NFD'))).toBe('¿Niño? “Añadir” – 3 €')
  })

  it('replaces what the standard fonts cannot write and keeps line breaks', () => {
    expect(toWinAnsi('fuga 💧\r\nΩ\tok')).toBe('fuga ?\n? ok')
  })
})

describe('wrapText', () => {
  const widthOf = (text: string) => text.length

  it('breaks between words and keeps paragraphs', () => {
    expect(wrapText('uno dos tres\ncuatro', 8, widthOf)).toEqual(['uno dos', 'tres', 'cuatro'])
  })

  it('cuts a word wider than the line', () => {
    expect(wrapText('a abcdefghij', 4, widthOf)).toEqual(['a', 'abcd', 'efgh', 'ij'])
  })
})

describe('planFileName', () => {
  it('drops what a file name cannot hold', () => {
    expect(planFileName('Nivel 1/2: "A"', ' - pines')).toBe('Nivel 1 2 A - pines.pdf')
    expect(planFileName('///')).toBe('plan.pdf')
  })
})

describe('mapLimited', () => {
  it('keeps the order and never runs more than the limit', async () => {
    let running = 0
    let most = 0
    const results = await mapLimited([30, 10, 20, 0, 5], 2, async (wait) => {
      most = Math.max(most, ++running)
      await new Promise((resolve) => setTimeout(resolve, wait))
      running--
      return wait
    })
    expect(results).toEqual([30, 10, 20, 0, 5])
    expect(most).toBe(2)
  })
})
