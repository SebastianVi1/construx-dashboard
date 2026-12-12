import { describe, expect, it } from 'bun:test'
import type { PayrollPerson } from '../../../features/payroll/payrollApi'
import {
  addPerson,
  clearPaid,
  filterPeople,
  groupCard,
  isValidCard,
  isValidPhone,
  maskCard,
  normalizeCard,
  recount,
  replacePerson,
  withoutPerson,
} from '../../../features/payroll/payrollFormat'

function person(id: string, name: string | null, extra: Partial<PayrollPerson> = {}): PayrollPerson {
  return {
    id,
    kind: 'MEMBER',
    membershipId: id,
    fullName: name,
    avatarUrl: null,
    position: null,
    phoneNumber: null,
    active: true,
    paidAt: null,
    bank: null,
    ...extra,
  }
}

const bbva = { holderName: 'Ana Perez', bankName: 'BBVA', cardLast4: '1111', updatedAt: '2026-12-11T18:00:00Z' }
const banorte = { holderName: 'Carlos Ruiz', bankName: 'Banorte', cardLast4: '4444', updatedAt: '2026-12-01T10:00:00Z' }
const people = [
  person('a', 'Ana Perez', { bank: bbva, paidAt: '2026-12-12T18:00:00Z' }),
  person('b', 'Luis Gomez'),
  person('c', null, { bank: banorte }),
  person('d', 'Maria Soto', { kind: 'EXTERNAL', membershipId: null, position: 'Electricista' }),
  person('e', 'Pedro Lara', { kind: 'EXTERNAL', membershipId: null, active: false, paidAt: '2026-12-12T17:00:00Z' }),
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

describe('isValidPhone', () => {
  it('allows an empty phone and international numbers with separators', () => {
    expect(isValidPhone('')).toBe(true)
    expect(isValidPhone('+52 (55) 1234-5678')).toBe(true)
  })

  it('rejects numbers without the country code or with letters', () => {
    expect(isValidPhone('5512345678')).toBe(false)
    expect(isValidPhone('+52 abc')).toBe(false)
    expect(isValidPhone('+0123')).toBe(false)
  })
})

describe('filterPeople', () => {
  const ids = (list: PayrollPerson[]) => list.map((p) => p.id)

  it('returns everyone without a query', () => {
    expect(filterPeople(people, '', 'all')).toHaveLength(5)
  })

  it('searches the name, position, holder and bank, ignoring case and spaces around', () => {
    expect(ids(filterPeople(people, '  luis ', 'all'))).toEqual(['b'])
    expect(ids(filterPeople(people, 'carlos', 'all'))).toEqual(['c'])
    expect(ids(filterPeople(people, 'BANORTE', 'all'))).toEqual(['c'])
    expect(ids(filterPeople(people, 'electric', 'all'))).toEqual(['d'])
    expect(filterPeople(people, 'zzz', 'all')).toEqual([])
  })

  it('splits Active from Inactive people', () => {
    expect(ids(filterPeople(people, '', 'active'))).toEqual(['a', 'b', 'c', 'd'])
    expect(ids(filterPeople(people, '', 'inactive'))).toEqual(['e'])
  })

  it('splits paid from unpaid among Active people only', () => {
    expect(ids(filterPeople(people, '', 'paid'))).toEqual(['a'])
    // Pedro was paid but is Inactive: he is neither pending nor counted as paid.
    expect(ids(filterPeople(people, '', 'unpaid'))).toEqual(['b', 'c', 'd'])
  })

  it('counts as missing only Active people without bank details', () => {
    expect(ids(filterPeople(people, '', 'missing'))).toEqual(['b', 'd'])
    expect(filterPeople(people, 'ana', 'missing')).toEqual([])
  })
})

describe('list helpers', () => {
  const list = recount(people)

  it('counts Active people and leaves Inactive ones out of the pending ones', () => {
    expect(list).toMatchObject({ total: 5, active: 4, inactive: 1, withDetails: 2, missing: 2 })
  })

  it('counts paid and unpaid among Active people only', () => {
    expect(list).toMatchObject({ paid: 1, unpaid: 3 })
  })

  it('moves a person between paid and unpaid', () => {
    expect(replacePerson(list, person('b', 'Luis Gomez', { paidAt: '2026-12-12T19:00:00Z' }))).toMatchObject({ paid: 2, unpaid: 2 })
  })

  it('clears every payment to start the next round and changes nothing else', () => {
    const next = clearPaid(list)
    expect(next).toMatchObject({ paid: 0, unpaid: 4, active: 4, inactive: 1, withDetails: 2, missing: 2 })
    expect(next.people.every((p) => p.paidAt === null)).toBe(true)
    expect(next.people.find((p) => p.id === 'a')?.bank).toEqual(bbva)
  })

  it('swaps a row and recounts', () => {
    const next = replacePerson(list, person('b', 'Luis Gomez', { bank: bbva }))
    expect(next).toMatchObject({ total: 5, withDetails: 3, missing: 1 })
  })

  it('moves a person between Active and Inactive', () => {
    const next = replacePerson(list, person('a', 'Ana Perez', { bank: bbva, active: false }))
    expect(next).toMatchObject({ active: 3, inactive: 2, withDetails: 1, missing: 2 })
  })

  it('counts removed details as missing', () => {
    expect(replacePerson(list, person('a', 'Ana Perez'))).toMatchObject({ withDetails: 1, missing: 3 })
  })

  it('adds and removes a person', () => {
    const added = addPerson(list, person('f', 'Nueva', { kind: 'EXTERNAL', membershipId: null }))
    expect(added).toMatchObject({ total: 6, active: 5, missing: 3 })
    expect(withoutPerson(added, 'f')).toMatchObject({ total: 5, active: 4, missing: 2 })
  })
})
