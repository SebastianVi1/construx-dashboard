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

export type PayrollFilter = 'all' | 'missing'

function includes(text: string | null | undefined, needle: string): boolean {
  return text != null && text.toLowerCase().includes(needle)
}

/** People matching the search (name, holder or bank) and, optionally, only those without bank details. */
export function filterPeople(people: PayrollPerson[], query: string, filter: PayrollFilter): PayrollPerson[] {
  const needle = query.trim().toLowerCase()
  return people.filter((person) => {
    if (filter === 'missing' && person.bank !== null) return false
    if (!needle) return true
    return includes(person.fullName, needle) || includes(person.bank?.holderName, needle) || includes(person.bank?.bankName, needle)
  })
}

/** The list with one person's row swapped in; the counts follow from the rows. */
export function replacePerson(list: PayrollList, person: PayrollPerson): PayrollList {
  const people = list.people.map((current) => (current.membershipId === person.membershipId ? person : current))
  const withDetails = people.filter((current) => current.bank !== null).length
  return { total: people.length, withDetails, missing: people.length - withDetails, people }
}
