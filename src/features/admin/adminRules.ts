import type { CurrentUser } from '../auth/schemas'

/** Whether to link and show `/admin`; the server answers 404 to everyone else. */
export function seesAdmin(user: CurrentUser | null): boolean {
  return user?.platformAdmin === true
}
