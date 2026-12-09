/** Days left before the end date (inclusive) at which a phase counts as "due soon". */
export const DUE_SOON_DAYS = 7

export type ScheduleStatus = 'completed' | 'overdue' | 'dueSoon' | 'onTime'

const MS_PER_DAY = 24 * 60 * 60 * 1000

/** The local calendar date of `date` as a day number, so differences ignore time of day and DST. */
function localDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY
}

/**
 * Schedule status of a phase from its end date (an API instant), whether it is completed and today.
 * Compares local calendar dates only. Null when there is no valid end date, so no badge is shown.
 * A completed phase is always 'completed', never overdue or due soon.
 */
export function getScheduleStatus(
  endDate: string | null | undefined,
  completed: boolean,
  today: Date,
): ScheduleStatus | null {
  if (!endDate) return null
  const end = new Date(endDate)
  if (Number.isNaN(end.getTime())) return null
  if (completed) return 'completed'
  const daysLeft = localDay(end) - localDay(today)
  if (daysLeft < 0) return 'overdue'
  if (daysLeft <= DUE_SOON_DAYS) return 'dueSoon'
  return 'onTime'
}
