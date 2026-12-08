import { useRemoteData } from '../../components/data/useRemoteData'
import { listGoals, type Goal } from '../goals/goalsApi'
import { listTasks, type Task } from '../tasks/tasksApi'

type Site = { organizationId: string; siteId: string }

/** The site's phases: where a new task goes, and what the tasks are grouped under. */
export function usePhases({ organizationId, siteId }: Site, enabled: boolean) {
  return useRemoteData(enabled ? `${organizationId}:${siteId}:phases` : null, () =>
    listGoals(organizationId, siteId),
  )
}

/** The tasks of each phase by phase id. Loads once the phases are known. */
export function useTasksByPhase({ organizationId, siteId }: Site, phases: Goal[] | undefined, enabled: boolean) {
  const phaseIds = (phases ?? []).map((phase) => phase.id)
  return useRemoteData(enabled && phases ? `${organizationId}:${siteId}:tasks:${phaseIds.join(',')}` : null, async () => {
    const lists = await Promise.all(
      phaseIds.map((goalId) => listTasks({ organizationId, siteId, goalId })),
    )
    return Object.fromEntries(phaseIds.map((goalId, index) => [goalId, lists[index]])) as Record<string, Task[]>
  })
}
