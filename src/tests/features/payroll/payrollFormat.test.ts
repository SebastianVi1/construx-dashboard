import { describe, expect, it } from 'bun:test'
import type { PayrollList, PayrollPerson } from '../../../features/payroll/payrollApi'
import {
  filterPeople,
  groupCard,
  isValidCard,
  maskCard,
  normalizeCard,
  replacePerson,
} from '../../../features/payroll/payrollFormat'

function person(id: string, name: string | null, bank: PayrollPerson['bank'] = null): PayrollPerson {
  return { membershipId: id, fullName: name, avatarUrl: null, bank }
}

const bbva = { holderName: 'Ana Perez', bankName: 'BBVA', cardLast4: '1111', updatedAt: '2026-12-11T18:00:00Z' }
const people = [
  person('a', 'Ana Perez', bbva),
  person('b', 'Luis Gomez'),
  person('c', null, { holderName: 'Carlos Ruiz', bankName: 'Banorte', cardLast4: '4444', updatedAt: '2026-12-01T10:00:00Z' }),
]

describe('card helpers', () => {
  it('drops spaces and hyphens', () => {
    expect(normalizeCard('4111 1111-1111 1111')).toBe('4111111111111111')
  })

  it('accepts valid numbers and rejects a bad check digit, letters and odd lengths', () => {
    expect(isValidCard('4111 1111 1111 1111')).toBe(true)
    expect(isValidCard('5555555555554444')).toBe(true)
    expect(isValidCard('378282246310005')).toBe(true)
    expect(isValidCard('4111111111111112')).toBe(false)
    expect(isValidCard('4111 1111 1111 111X')).toBe(false)
    expect(isValidCard('411111111111')).toBe(false)
    expect(isValidCard('41111111111111111111')).toBe(false)
    expect(isValidCard('')).toBe(false)
  })

  it('masks to the last four digits and groups in fours', () => {
    expect(maskCard('1111')).toBe('•••• 1111')
    expect(groupCard('4111111111111111')).toBe('4111 1111 1111 1111')
    expect(groupCard('378282246310005')).toBe('3782 8224 6310 005')
  })
})

describe('filterPeople', () => {
  it('returns everyone without a query', () => {
    expect(filterPeople(people, '', 'all')).toHaveLength(3)
  })

  it('searches the name, the holder and the bank, ignoring case and spaces around', () => {
    expect(filterPeople(people, '  luis ', 'all').map((p) => p.membershipId)).toEqual(['b'])
    expect(filterPeople(people, 'carlos', 'all').map((p) => p.membershipId)).toEqual(['c'])
    expect(filterPeople(people, 'BANORTE', 'all').map((p) => p.membershipId)).toEqual(['c'])
    expect(filterPeople(people, 'zzz', 'all')).toEqual([])
  })

  it('keeps only people without bank details when asked', () => {
    expect(filterPeople(people, '', 'missing').map((p) => p.membershipId)).toEqual(['b'])
    expect(filterPeople(people, 'ana', 'missing')).toEqual([])
  })
})

describe('replacePerson', () => {
  const list: PayrollList = { total: 3, withDetails: 2, missing: 1, people }

  it('swaps the row and recounts', () => {
    const next = replacePerson(list, person('b', 'Luis Gomez', { ...bbva, holderName: 'Luis Gomez' }))
    expect(next.people.find((p) => p.membershipId === 'b')?.bank?.holderName).toBe('Luis Gomez')
    expect(next).toMatchObject({ total: 3, withDetails: 3, missing: 0 })
  })

  it('counts a removed detail as missing', () => {
    const next = replacePerson(list, person('a', 'Ana Perez'))
    expect(next).toMatchObject({ total: 3, withDetails: 1, missing: 2 })
  })
})
