export type SiteProgress = { done: number; total: number; percent: number }

/** Task progress of a site, or null when the caller cannot see its tasks. */
export function siteProgress(site: { activityCount: number | null; doneCount: number | null }): SiteProgress | null {
  if (site.activityCount === null || site.doneCount === null) return null
  const total = site.activityCount
  const done = site.doneCount
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) }
}

/** Members who can still be added to a site: everyone not already on it. */
export function assignableMembers<T extends { membershipId: string }>(
  members: T[],
  access: { membershipId: string }[],
): T[] {
  const onSite = new Set(access.map((person) => person.membershipId))
  return members.filter((member) => !onSite.has(member.membershipId))
}

/** Lowercase without accents, so "perez" finds "Pérez". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/**
 * Members whose name or email holds every word of the query, in any order,
 * ignoring case and accents; all of them when the query is blank.
 */
export function filterCandidates<T extends { fullName: string | null; email: string }>(members: T[], query: string): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return members
  return members.filter((member) => {
    const haystack = fold(`${member.fullName ?? ''} ${member.email}`)
    return words.every((word) => haystack.includes(word))
  })
}
