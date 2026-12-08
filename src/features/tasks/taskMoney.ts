import { canPerform, type MyAccess } from '../permissions/can'
import type { Task } from './tasksApi'
import { isLead, isOnTeam } from './teamRules'

/**
 * UI affordances only: the server rechecks membership and the current Lead on every request. A task with child tasks
 * takes no expenses of its own; its team sees the spending of everything inside it, read-only (ADR 0012).
 */
export function taskMoneyActions(access: MyAccess | null, task: Task) {
  const lead = isLead(task, access?.membershipId ?? null)
  const manager = canPerform(access, 'MANAGE_BUDGET', task.projectId)
  const leaf = task.hasChildren !== true
  return {
    lead,
    view:
      lead ||
      canPerform(access, 'VIEW_BUDGET', task.projectId) ||
      (task.hasChildren === true && isOnTeam(task, access?.membershipId ?? null)),
    record: leaf && (lead || manager),
    /** Whoever may record may charge the Catalog, picked through the site lookup (docs/pricing.md §6.5, §6.7). */
    chargeCatalog: leaf && (lead || manager),
    /** Unit costs and the amount preview need VIEW_PRICES; the server leaves `unitCost` out otherwise. */
    seePrices: canPerform(access, 'VIEW_PRICES'),
    manage: (createdByMembershipId: string | null | undefined) =>
      manager || (lead && createdByMembershipId === access?.membershipId),
  }
}
