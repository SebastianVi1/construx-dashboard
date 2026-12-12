import type { PayrollList, PayrollPerson } from './payrollApi'

/** Smallest and largest card number the backend accepts (digits only). */
export const CARD_MIN_DIGITS = 13
export const CARD_MAX_DIGITS = 19

/** What was typed without spaces and hyphens: only the digits are ever sent or stored. */
export function normalizeCard(raw: string): string {
  return raw.replace(/[\s-]/g, '')
}

/** Luhn check digit, the same rule the backend applies. */
function luhnHolds(digits: string): boolean {
  let sum = 0
  let doubled = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48
    if (doubled) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    doubled = !doubled
  }
  return sum % 10 === 0
}

/** 13 to 19 digits with a valid check digit. The server still has the last word. */
export function isValidCard(raw: string): boolean {
  const digits = normalizeCard(raw)
  return /^[0-9]+$/.test(digits) && digits.length >= CARD_MIN_DIGITS && digits.length <= CARD_MAX_DIGITS && luhnHolds(digits)
}

/** "•••• 1234": the only part of a card the list ever shows. */
export function maskCard(last4: string): string {
  return `•••• ${last4}`
}

/** Digits in blocks of four, for reading a card number back. */
export function groupCard(digits: string): string {
  return normalizeCard(digits).replace(/(.{4})(?=.)/g, '$1 ')
}

/**
 * `missing` is Active people without bank details; `unpaid` and `paid` are Active people by the round's check.
 * An Inactive person is never pending.
 */
export type PayrollFilter = 'all' | 'active' | 'inactive' | 'unpaid' | 'paid' | 'missing'

function includes(text: string | null | undefined, needle: string): boolean {
  return text != null && text.toLowerCase().includes(needle)
}

/** People matching the search (name, position, holder or bank) and the filter. */
export function filterPeople(people: PayrollPerson[], query: string, filter: PayrollFilter): PayrollPerson[] {
  const needle = query.trim().toLowerCase()
  return people.filter((person) => {
    if (filter === 'active' && !person.active) return false
    if (filter === 'inactive' && person.active) return false
    if (filter === 'missing' && (!person.active || person.bank !== null)) return false
    if (filter === 'unpaid' && (!person.active || person.paidAt !== null)) return false
    if (filter === 'paid' && (!person.active || person.paidAt === null)) return false
    if (!needle) return true
    return (
      includes(person.fullName, needle) ||
      includes(person.position, needle) ||
      includes(person.bank?.holderName, needle) ||
      includes(person.bank?.bankName, needle)
    )
  })
}

/** The list for these people, with every count taken from the rows. */
export function recount(people: PayrollPerson[]): PayrollList {
  const active = people.filter((person) => person.active)
  const withDetails = active.filter((person) => person.bank !== null).length
  const paid = active.filter((person) => person.paidAt !== null).length
  return {
    total: people.length,
    active: active.length,
    inactive: people.length - active.length,
    paid,
    unpaid: active.length - paid,
    withDetails,
    missing: active.length - withDetails,
    people,
  }
}

/** The list with one person's row swapped in. */
export function replacePerson(list: PayrollList, person: PayrollPerson): PayrollList {
  return recount(list.people.map((current) => (current.id === person.id ? person : current)))
}

/** The list with a new person added. */
export function addPerson(list: PayrollList, person: PayrollPerson): PayrollList {
  return recount([...list.people, person])
}

/** The list without one person. */
export function withoutPerson(list: PayrollList, personId: string): PayrollList {
  return recount(list.people.filter((current) => current.id !== personId))
}

/** E.164 once spaces, hyphens and parentheses are dropped; empty is fine, the phone is optional. */
export function isValidPhone(raw: string): boolean {
  const phone = raw.replace(/[\s\-()]/g, '')
  return phone === '' || /^\+[1-9][0-9]{1,14}$/.test(phone)
}

/** The list after a round reset: nobody is marked as paid. */
export function clearPaid(list: PayrollList): PayrollList {
  return recount(list.people.map((person) => (person.paidAt === null ? person : { ...person, paidAt: null })))
}
