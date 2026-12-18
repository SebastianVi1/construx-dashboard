import { describe, expect, it } from 'bun:test'
import { daysLate, dueText, instantToLocalInput, isOverdue, localInputToInstant } from '../../../features/goals/dueAt'

describe('due date', () => {
  it('turns a local date input into the instant at midnight of that day', () => {
    expect(localInputToInstant('2026-12-15')).toBe(new Date(2026, 11, 15).toISOString())
  })

  it('rejects an empty or malformed input', () => {
    expect(localInputToInstant('')).toBeNull()
    expect(localInputToInstant('tomorrow')).toBeNull()
    expect(localInputToInstant('2026-12-15T18:30')).toBeNull()
  })

  it('shows an instant as a local date input value and round-trips it', () => {
    const instant = new Date(2027, 0, 5).toISOString()
    expect(instantToLocalInput(instant)).toBe('2027-01-05')
    expect(localInputToInstant(instantToLocalInput(instant))).toBe(new Date(2027, 0, 5).toISOString())
  })

  it('formats a due instant with date only in the given locale and zone', () => {
    const text = dueText('2026-12-15T23:59:00Z', 'en-US', 'UTC')
    expect(text).toContain('Dec 15, 2026')
    expect(text).not.toMatch(/\d+:\d+/)
    expect(dueText('2026-12-15T23:59:00Z', 'es', 'UTC')).toContain('15 dic 2026')
  })

  it('is overdue from the day after the due day', () => {
    const due = new Date(2026, 11, 15).toISOString()
    expect(isOverdue(due, new Date(2026, 11, 15, 23, 59))).toBe(false)
    expect(isOverdue(due, new Date(2026, 11, 16))).toBe(true)
    expect(daysLate(due, new Date(2026, 11, 20, 12))).toBe(5)
    expect(daysLate(due, new Date(2026, 11, 1))).toBe(0)
  })
})
